from django.urls import path,include
from rest_framework.routers import DefaultRouter
from .views import *
router=DefaultRouter();router.register("librarian/seats",LibrarianSeats,basename="lib-seats")
urlpatterns=[
 path("users/register/",RegisterView.as_view()),path("users/me/",MeView.as_view()),path("users/logout/",LogoutView.as_view()),
 path("seats/",SeatList.as_view()),path("seats/<int:pk>/",SeatDetail.as_view()),path("seats/<int:pk>/availability/",AvailabilityView.as_view()),
 path("zones/",ZonesView.as_view()),path("reservations/",ReservationsView.as_view()),path("reservations/<int:pk>/",ReservationDetail.as_view()),
 path("reservations/<int:pk>/<str:action>/",ReservationAction.as_view()),path("profile/",ProfileView.as_view()),
 path("librarian/occupancy/",OccupancyView.as_view()),path("librarian/dashboard/",DashboardView.as_view()),
 path("librarian/reservations/",LibrarianReservationsView.as_view()),
 path("librarian/reservations/<int:pk>/<str:action>/",LibrarianReservationAction.as_view()),
 path("",include(router.urls)),
]
