"""Who can sign in. Staff use CPG Studio; clients and partners only reach the client area, and a
Lite user only Warehouse Wizard Lite."""

from typing import Literal

StaffRole = Literal["admin", "member"]
ExternalRole = Literal["client_admin", "client_user", "supplier", "subcontractor", "lite_user"]
Role = StaffRole | ExternalRole

STAFF_ROLES = ("admin", "member")


def is_staff(role: str) -> bool:
    return role in STAFF_ROLES
