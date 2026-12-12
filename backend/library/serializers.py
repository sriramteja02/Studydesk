from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework import serializers
from .models import UserProfile,Seat,Reservation,blocking
User=get_user_model()
class RegisterSerializer(serializers.Serializer):
 username=serializers.CharField(max_length=150)
 email=serializers.EmailField(required=False,allow_blank=True)
 password=serializers.CharField(write_only=True,min_length=6)
 level=serializers.ChoiceField(choices=UserProfile._meta.get_field("level").choices,default="undergraduate")
 def validate_username(self,v):
  if User.objects.filter(username=v).exists(): raise serializers.ValidationError("A user with that username already exists.")
  return v
 def create(self,d):
  u=User.objects.create_user(username=d["username"],email=d.get("email",""),password=d["password"])
  u.profile.level=d["level"]; u.profile.save(); return u
class UserSerializer(serializers.ModelSerializer):
 user_type=serializers.CharField(source="profile.user_type",read_only=True)
 level=serializers.CharField(source="profile.level",read_only=True)
 class Meta: model=User; fields=["id","username","email","user_type","level"]
class SeatSerializer(serializers.ModelSerializer):
 freenow=serializers.SerializerMethodField()
 class Meta:
  model=Seat; fields=["id","label","zone","floor","category","capacity","facilities","rating","imageUrl","is_research","is_out_of_service","freenow"]
 def get_freenow(self,o):
  n=timezone.now()
  return not blocking(o.reservations.all(),n).filter(starts_at__lte=n,ends_at__gt=n).exists()
class LibrarianSeatSerializer(serializers.ModelSerializer):
 image_url=serializers.URLField(source="imageUrl",required=False,allow_blank=True)
 class Meta:
  model=Seat; fields=["id","label","zone","floor","category","capacity","facilities","rating","image_url","is_research","is_out_of_service"]
class ReservationSerializer(serializers.ModelSerializer):
 effective_status=serializers.CharField(read_only=True)
 grace_until=serializers.DateTimeField(read_only=True)
 student_username=serializers.CharField(source="student.username",read_only=True)
 student_level=serializers.CharField(source="student.profile.level",read_only=True)
 class Meta:
  model=Reservation
  fields=["id","seat","seat_label","zone","student_username","student_level","starts_at","ends_at","checkin_code","checked_in_at","status","effective_status","hours_booked","hours_used","created_at","ended_at","grace_until"]
class OccupancySerializer(serializers.ModelSerializer):
 state=serializers.SerializerMethodField()
 minutes_left=serializers.SerializerMethodField()
 class Meta:
  model=Seat; fields=["id","label","zone","floor","category","capacity","is_out_of_service","state","minutes_left"]
 def reservation(self,o):
  n=timezone.now()
  return blocking(o.reservations.all(),n).filter(starts_at__lte=n,ends_at__gt=n).first()
 def get_state(self,o):
  if o.is_out_of_service:return "out_of_service"
  r=self.reservation(o)
  if not r:return "free"
  if r.status=="checked_in":return "occupied"
  if r.status=="pending":return "pending"
  return "awaiting"
 def get_minutes_left(self,o):
  r=self.reservation(o)
  return max(0,int((r.grace_until-timezone.now()).total_seconds()//60)) if r and r.status=="reserved" else 0
