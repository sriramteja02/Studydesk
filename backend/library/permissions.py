from rest_framework.permissions import BasePermission
class IsLibrarian(BasePermission):
 def has_permission(self,request,view):
  return bool(request.user.is_authenticated and hasattr(request.user,"profile") and request.user.profile.user_type=="librarian")
class IsStudent(BasePermission):
 def has_permission(self,request,view):
  return bool(request.user.is_authenticated and hasattr(request.user,"profile") and request.user.profile.user_type=="student")
