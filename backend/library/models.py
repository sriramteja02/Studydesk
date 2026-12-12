import secrets,string
from datetime import timedelta
from decimal import Decimal
from django.conf import settings
from django.db import models
from django.utils import timezone
GRACE=timedelta(minutes=15)
BOOKING_CUTOFF=timedelta(minutes=10)
class UserProfile(models.Model):
 user=models.OneToOneField(settings.AUTH_USER_MODEL,on_delete=models.CASCADE,related_name="profile")
 user_type=models.CharField(max_length=20,choices=[("student","Student"),("librarian","Librarian")],default="student")
 level=models.CharField(max_length=20,choices=[("undergraduate","Undergraduate"),("postgraduate","Postgraduate")],default="undergraduate")
 library_name=models.CharField(max_length=120,default="Central Library")
class Seat(models.Model):
 CATEGORIES=[(x,x) for x in ["Quiet Zone","Group Study","Computer Lab","Discussion Rooms","Media Lab"]]
 label=models.CharField(max_length=30,unique=True)
 zone=models.CharField(max_length=80)
 floor=models.PositiveSmallIntegerField(default=0)
 category=models.CharField(max_length=40,choices=CATEGORIES)
 capacity=models.PositiveSmallIntegerField(default=1)
 facilities=models.CharField(max_length=300,blank=True)
 rating=models.DecimalField(max_digits=2,decimal_places=1,default=Decimal("4.5"))
 imageUrl=models.URLField(blank=True)
 is_research=models.BooleanField(default=False)
 is_out_of_service=models.BooleanField(default=False)
 librarian=models.ForeignKey(settings.AUTH_USER_MODEL,null=True,blank=True,on_delete=models.SET_NULL,related_name="managed_seats")
 def __str__(self): return self.label
class Reservation(models.Model):
 STATUSES=[(x,x.replace("_"," ").title()) for x in ["pending","reserved","checked_in","completed","cancelled","released","rejected"]]
 seat=models.ForeignKey(Seat,on_delete=models.PROTECT,related_name="reservations")
 student=models.ForeignKey(settings.AUTH_USER_MODEL,on_delete=models.CASCADE,related_name="reservations")
 starts_at=models.DateTimeField()
 ends_at=models.DateTimeField()
 checkin_code=models.CharField(max_length=4)
 checked_in_at=models.DateTimeField(null=True,blank=True)
 status=models.CharField(max_length=20,choices=STATUSES,default="reserved")
 hours_booked=models.DecimalField(max_digits=5,decimal_places=2,default=0)
 hours_used=models.DecimalField(max_digits=5,decimal_places=2,default=0)
 seat_label=models.CharField(max_length=30,blank=True)
 zone=models.CharField(max_length=80,blank=True)
 created_at=models.DateTimeField(auto_now_add=True)
 ended_at=models.DateTimeField(null=True,blank=True)
 class Meta: ordering=["-starts_at"]
 @property
 def is_auto_released(self):
  return self.status=="reserved" and self.checked_in_at is None and timezone.now()>self.starts_at+GRACE
 @property
 def is_blocking(self):
  return self.status in ("pending","reserved","checked_in") and not self.is_auto_released
 @property
 def effective_status(self): return "released" if self.is_auto_released else self.status
 @property
 def grace_until(self): return self.starts_at+GRACE
 @staticmethod
 def new_code(): return "".join(secrets.choice(string.ascii_uppercase+string.digits) for _ in range(4))
def blocking(qs,now=None):
 now=now or timezone.now()
 return qs.filter(status__in=("pending","reserved","checked_in")).exclude(
  status="reserved",checked_in_at__isnull=True,starts_at__lt=now-GRACE)
