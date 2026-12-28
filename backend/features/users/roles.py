"""Who can sign in. Staff use CPG Studio; external people only ever reach the client area."""

from typing import Literal

StaffRole = Literal["admin", "member"]
ExternalRole = Literal["client_admin", "client_user", "supplier", "subcontractor"]
Role = StaffRole | ExternalRole

STAFF_ROLES = ("admin", "member")


def is_staff(role: str) -> bool:
    return role in STAFF_ROLES
