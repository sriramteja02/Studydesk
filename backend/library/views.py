from datetime import datetime,date,time,timedelta
from decimal import Decimal
from django.contrib.auth import get_user_model
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.exceptions import TokenError
from django.db import transaction
from django.db.models import Sum,Count
from django.utils import timezone
from rest_framework import generics,viewsets
from rest_framework.views import APIView
from rest_framework.permissions import AllowAny,IsAuthenticated
from rest_framework.response import Response
from rest_framework import status
from rest_framework.decorators import api_view
from .models import Seat,Reservation,UserProfile,blocking,BOOKING_CUTOFF
from .serializers import *
from .permissions import IsLibrarian,IsStudent
User=get_user_model()
def err(msg,code=400): return Response({"detail":msg},status=code)
def day_bounds(d):
 return (timezone.make_aware(datetime.combine(d,time(8))),timezone.make_aware(datetime.combine(d,time(22))))
class RegisterView(APIView):
 permission_classes=[AllowAny]
 def post(self,r):
  s=RegisterSerializer(data=r.data); s.is_valid(raise_exception=True); s.save()
  return Response({"message":"Account created!"},status=201)
class MeView(APIView):
 permission_classes=[IsAuthenticated]
 def get(self,r): return Response(UserSerializer(r.user).data)
 def patch(self,r):
  if "level" in r.data or "user_type" in r.data:return err("Account privileges cannot be changed.")
  r.user.email=r.data.get("email",r.user.email);r.user.save();return Response(UserSerializer(r.user).data)
class LogoutView(APIView):
 permission_classes=[IsAuthenticated]
 def post(self,r):
  token=r.data.get("refresh")
  if token:
   try: RefreshToken(token).blacklist()
   except TokenError: pass
  return Response(status=205)
class SeatList(generics.ListAPIView):
 serializer_class=SeatSerializer
 permission_classes=[AllowAny]
 def get_queryset(self):
  q=Seat.objects.filter(is_out_of_service=False)
  u=self.request.user
  if not(u.is_authenticated and getattr(getattr(u,"profile",None),"level","")=="postgraduate"):q=q.filter(is_research=False)
  params=self.request.query_params
  for field in ("category","zone","floor"):
   if params.get(field): q=q.filter(**{field:params[field]})
  if params.get("min_capacity"):
   try:q=q.filter(capacity__gte=int(params["min_capacity"]))
   except ValueError:pass
  if params.get("rating"):
   try:q=q.filter(rating__gte=float(params["rating"]))
   except ValueError:pass
  if params.get("is_research") in ("true","false"):
   q=q.filter(is_research=params["is_research"]=="true")
  if params.get("search"):
   from django.db.models import Q
   q=q.filter(Q(label__icontains=params["search"])|Q(zone__icontains=params["search"]))
  ordering=params.get("ordering","floor,label")
  allowed={"label","-label","floor","-floor","rating","-rating","zone","-zone"}
  if ordering not in allowed: ordering="floor,label"
  return q.order_by(*ordering.split(","))
 def list(self,request,*a,**kw):
  response=super().list(request,*a,**kw)
  if isinstance(response.data,dict) and "results" in response.data:
   response.data["total_pages"]=self.paginator.page.paginator.num_pages
  return response
class SeatDetail(generics.RetrieveAPIView):
 serializer_class=SeatSerializer
 permission_classes=[AllowAny]
 def get_queryset(self):
  q=Seat.objects.filter(is_out_of_service=False);u=self.request.user
  if not(u.is_authenticated and getattr(getattr(u,"profile",None),"level","")=="postgraduate"):q=q.filter(is_research=False)
  return q
class ZonesView(APIView):
 permission_classes=[AllowAny]
 def get(self,r):return Response(list(Seat.objects.filter(is_out_of_service=False).values_list("zone",flat=True).distinct().order_by("zone")))
class AvailabilityView(APIView):
 permission_classes=[AllowAny]
 def get(self,r,pk):
  seat=Seat.objects.filter(pk=pk,is_out_of_service=False).first()
  if not seat:return err("Seat not found.",404)
  u=r.user
  if seat.is_research and not(u.is_authenticated and getattr(getattr(u,"profile",None),"level","")=="postgraduate"):
   return err("Research cabins are for postgraduate students." if u.is_authenticated else "Sign in to see the research cabins.",403 if u.is_authenticated else 401)
  try:d=date.fromisoformat(r.query_params.get("date",""))
  except ValueError:d=timezone.localdate()
  start,end=day_bounds(d);now=timezone.now();cutoff_now=now+BOOKING_CUTOFF
  qs=blocking(Reservation.objects.filter(seat=seat,starts_at__lt=end,ends_at__gt=start),now)
  result=[]
  for h in range(8,22):
   s=timezone.make_aware(datetime.combine(d,time(h)));e=s+timedelta(hours=1)
   clash=qs.filter(starts_at__lt=e,ends_at__gt=s).first()
   if s<=cutoff_now:reason="expired"
   elif clash:reason="checked_in" if clash.status=="checked_in" else "pending" if clash.status=="pending" else "reserved"
   else:reason=""
   result.append({"starts_at":s.isoformat(),"ends_at":e.isoformat(),"start_time":s.strftime("%H:%M"),"end_time":e.strftime("%H:%M"),"is_free":not reason,"reason":reason})
  return Response(result)
class ReservationsView(APIView):
 permission_classes=[IsAuthenticated]
 def get(self,r):return Response(ReservationSerializer(Reservation.objects.filter(student=r.user).select_related("seat","student","student__profile"),many=True).data)
 @transaction.atomic
 def post(self,r):
  if getattr(getattr(r.user,"profile",None),"user_type","student")!="student":
   return err("Only student accounts can book study spaces.",403)
  seat=Seat.objects.select_for_update().filter(pk=r.data.get("seat"),is_out_of_service=False).first()
  if not seat:return err("This seat is unavailable.",404)
  if seat.is_research and r.user.profile.level!="postgraduate":return err("Research cabins are for postgraduate students.",403)
  try:
   s=datetime.fromisoformat(r.data["starts_at"].replace("Z","+00:00"));e=datetime.fromisoformat(r.data["ends_at"].replace("Z","+00:00"))
   if timezone.is_naive(s):s=timezone.make_aware(s)
   if timezone.is_naive(e):e=timezone.make_aware(e)
   s=timezone.localtime(s);e=timezone.localtime(e)
  except Exception:return err("Choose a valid start and end time.")
  now=timezone.now()
  if e<=s or s<=now+BOOKING_CUTOFF:return err("This slot has expired. Bookings close 10 minutes before the session starts.")
  if s.minute or e.minute or s.second or e.second or s.date()!=(e-timedelta(seconds=1)).date() or s.hour<8 or (e-timedelta(seconds=1)).hour>=22:
   return err("Bookings must use whole-hour blocks between 08:00 and 22:00.")
  hours=Decimal(str((e-s).total_seconds()/3600)).quantize(Decimal(".01"))
  own=blocking(Reservation.objects.filter(student=r.user))
  overlap=own.filter(starts_at__lt=e,ends_at__gt=s).first()
  if overlap:return err(f"You already have a booking at {overlap.seat_label} during this time.")
  ds,de=day_bounds(s.date())
  used=own.filter(starts_at__lt=de,ends_at__gt=ds).aggregate(v=Sum("hours_booked"))["v"] or Decimal("0")
  if used+hours>4:return err(f"Daily limit is 4 hours. You have {used:.2f} booked; this request is {hours:.2f}.")
  if blocking(Reservation.objects.filter(seat=seat,starts_at__lt=e,ends_at__gt=s)).exists():return err("This block was just reserved. Refresh availability.",409)
  row=Reservation.objects.create(seat=seat,student=r.user,starts_at=s,ends_at=e,checkin_code=Reservation.new_code(),status="pending",hours_booked=hours,seat_label=seat.label,zone=seat.zone)
  return Response(ReservationSerializer(row).data,status=201)
class ReservationDetail(generics.RetrieveAPIView):
 serializer_class=ReservationSerializer;permission_classes=[IsAuthenticated]
 def get_queryset(self):return Reservation.objects.filter(student=self.request.user)
class ReservationAction(APIView):
 permission_classes=[IsAuthenticated]
 def post(self,r,pk,action):
  row=Reservation.objects.filter(pk=pk,student=r.user).first()
  if not row:return err("Reservation not found.",404)
  now=timezone.now()
  if action=="checkin":
   if row.status=="pending":return err("This booking is awaiting librarian approval.")
   if row.status=="rejected":return err("This booking was rejected by the librarian.")
   if row.is_auto_released:return err("The fifteen-minute check-in window expired. Please choose another seat.",410)
   if now<row.starts_at:return err("Check-in opens when your booking starts.")
   if row.status!="reserved" or r.data.get("checkin_code","").upper()!=row.checkin_code:return err("The check-in code is incorrect.")
   row.status="checked_in";row.checked_in_at=now;row.save();return Response(ReservationSerializer(row).data)
  if action=="cancel":
   if row.status not in ("pending","reserved") or now>=row.starts_at:return err("Only pending or upcoming reservations can be cancelled.")
   row.status="cancelled";row.save();return Response(ReservationSerializer(row).data)
  if action=="end":
   if row.status!="checked_in":return err("Only an active checked-in session can be ended.")
   row.ended_at=now;row.status="completed"
   row.hours_used=Decimal(str(max(0,(now-row.checked_in_at).total_seconds())/3600)).quantize(Decimal(".01"))
   row.save();return Response(ReservationSerializer(row).data)
  return err("Unknown action.",404)
class ProfileView(APIView):
 permission_classes=[IsAuthenticated]
 def get(self,r):
  s,e=day_bounds(timezone.localdate());q=blocking(Reservation.objects.filter(student=r.user,starts_at__lt=e,ends_at__gt=s))
  booked=q.aggregate(v=Sum("hours_booked"))["v"] or Decimal("0");used=q.aggregate(v=Sum("hours_used"))["v"] or Decimal("0")
  return Response({"user":UserSerializer(r.user).data,"hours_booked_today":str(booked),"hours_used_today":str(used),"daily_limit":"4.00","remaining_hours":str(max(Decimal("0"),Decimal("4")-booked))})
class LibrarianSeats(viewsets.ModelViewSet):
 serializer_class=LibrarianSeatSerializer;permission_classes=[IsAuthenticated,IsLibrarian]
 queryset=Seat.objects.all().order_by("floor","label")
 def perform_create(self,s):s.save(librarian=self.request.user)
class OccupancyView(APIView):
 permission_classes=[IsAuthenticated,IsLibrarian]
 def get(self,r):
  q=Seat.objects.all().order_by("floor","label")
  if r.query_params.get("floor") not in (None,""):q=q.filter(floor=r.query_params["floor"])
  return Response(OccupancySerializer(q,many=True).data)
class DashboardView(APIView):
 permission_classes=[IsAuthenticated,IsLibrarian]
 def get(self,r):
  today=timezone.localdate();s,e=day_bounds(today);rows=Reservation.objects.filter(starts_at__lt=e,ends_at__gt=s)
  data=[]
  for i in range(6,-1,-1):
   d=today-timedelta(days=i);a,b=day_bounds(d);q=Reservation.objects.filter(starts_at__lt=b,ends_at__gt=a)
   data.append({"date":d.isoformat(),"hours_booked":str(q.aggregate(v=Sum("hours_booked"))["v"] or 0),"hours_used":str(q.aggregate(v=Sum("hours_used"))["v"] or 0)})
  booked=rows.aggregate(v=Sum("hours_booked"))["v"] or Decimal("0");used=rows.aggregate(v=Sum("hours_used"))["v"] or Decimal("0")
  no_show=sum(1 for x in Reservation.objects.filter(status="reserved",checked_in_at__isnull=True) if x.is_auto_released)
  occ=OccupancySerializer(Seat.objects.all(),many=True).data
  return Response({"total_seats":Seat.objects.count(),"available_seats":Seat.objects.filter(is_out_of_service=False).count(),
   "occupied_now":sum(x["state"]=="occupied" for x in occ),"awaiting_now":sum(x["state"]=="awaiting" for x in occ),
   "pending_now":sum(x["state"]=="pending" for x in occ),"pending_requests":Reservation.objects.filter(status="pending").count(),
   "free_now":sum(x["state"]=="free" for x in occ),"out_of_service":Seat.objects.filter(is_out_of_service=True).count(),
   "reservations_today":rows.count(),"hours_booked":str(booked),"hours_used":str(used),
   "utilisation_percent":str((used/booked*100 if booked else Decimal("0")).quantize(Decimal(".01"))),
   "no_show_rate_percent":str((Decimal(no_show)/max(1,rows.count())*100).quantize(Decimal(".01"))),
   "by_status":{k:Reservation.objects.filter(status=k).count() for k,_ in Reservation.STATUSES},"weekly_hours":data,"peak_hour":"—"})
class LibrarianReservationsView(APIView):
 permission_classes=[IsAuthenticated,IsLibrarian]
 def get(self,r):
  qs=Reservation.objects.select_related("seat","student","student__profile").order_by("-created_at")
  st=r.query_params.get("status")
  if st:qs=qs.filter(status=st)
  return Response(ReservationSerializer(qs,many=True).data)
class LibrarianReservationAction(APIView):
 permission_classes=[IsAuthenticated,IsLibrarian]
 def post(self,r,pk,action):
  row=Reservation.objects.select_related("seat","student","student__profile").filter(pk=pk).first()
  if not row:return err("Reservation not found.",404)
  if action=="accept":
   if row.status!="pending":return err("Only pending reservations can be accepted.")
   row.status="reserved";row.save();return Response(ReservationSerializer(row).data)
  if action=="reject":
   if row.status not in ("pending","reserved"):return err("Only pending or reserved bookings can be rejected.")
   if row.checked_in_at is not None:return err("Cannot reject an already checked-in reservation.")
   row.status="rejected";row.save();return Response(ReservationSerializer(row).data)
  return err("Unknown action.",404)
