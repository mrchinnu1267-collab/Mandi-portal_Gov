from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


def _validate_password(value: str) -> str:
    if len(value) < 8:
        raise ValueError("Password must be at least 8 characters long.")
    if len(value) > 128:
        raise ValueError("Password must be at most 128 characters long.")
    if not any(ch.isalpha() for ch in value) or not any(ch.isdigit() for ch in value):
        raise ValueError("Password must include at least one letter and one number.")
    return value


class RegisterRequest(StrictModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=120)
    preferred_language: str = Field(default="en", max_length=5)

    _password = field_validator("password")(_validate_password)


class LoginRequest(StrictModel):
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def check_email_like(cls, value: str) -> str:
        if "@" not in value or "." not in value.split("@", 1)[-1]:
            raise ValueError("Enter a valid email address.")
        return value


class ForgotPasswordRequest(StrictModel):
    email: EmailStr


class ResetPasswordRequest(StrictModel):
    token: str = Field(min_length=16, max_length=256)
    new_password: str = Field(min_length=8, max_length=128)

    _password = field_validator("new_password")(_validate_password)


class ProfileUpdate(StrictModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    preferred_language: str | None = Field(default=None, max_length=5)
    state_id: int | None = None
    district_id: int | None = None
    mandi_id: int | None = None
    village: str | None = Field(default=None, max_length=160)
    notification_preferences: dict | None = None


class FavoriteCreate(StrictModel):
    entity_type: Literal["commodity", "mandi"]
    entity_id: int = Field(gt=0)


class PriceAlertCreate(StrictModel):
    commodity_id: int = Field(gt=0)
    state_id: int | None = Field(default=None, gt=0)
    district_id: int | None = Field(default=None, gt=0)
    mandi_id: int | None = Field(default=None, gt=0)
    condition: Literal["above", "below"] = "above"
    target_price: Decimal = Field(gt=0, le=Decimal("10000000"))


class PriceAlertUpdate(StrictModel):
    condition: Literal["above", "below"] | None = None
    target_price: Decimal | None = Field(default=None, gt=0, le=Decimal("10000000"))
    is_active: bool | None = None


# Backwards-friendly aliases used in a few imports/docs
AlertCreate = PriceAlertCreate
AlertUpdate = PriceAlertUpdate


class CalculatorRequest(StrictModel):
    commodity_id: int | None = Field(default=None, gt=0)
    mandi_id: int | None = Field(default=None, gt=0)
    quantity: Decimal = Field(gt=0, le=Decimal("1000000"))
    unit: Literal["kg", "quintal"] = "quintal"
    expected_price_per_quintal: Decimal = Field(gt=0, le=Decimal("10000000"))
    transport_cost: Decimal = Field(default=Decimal("0"), ge=0, le=Decimal("10000000"))
    handling_cost: Decimal = Field(default=Decimal("0"), ge=0, le=Decimal("10000000"))


class MandiCreate(StrictModel):
    name: str = Field(min_length=2, max_length=240)
    state_id: int = Field(gt=0)
    district_id: int = Field(gt=0)
    latitude: Decimal | None = Field(default=None, ge=-90, le=90)
    longitude: Decimal | None = Field(default=None, ge=-180, le=180)
    is_active: bool = True

    @model_validator(mode="after")
    def coordinates_pair(self):
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Latitude and longitude must be provided together.")
        return self


class MandiUpdate(StrictModel):
    name: str | None = Field(default=None, min_length=2, max_length=240)
    latitude: Decimal | None = Field(default=None, ge=-90, le=90)
    longitude: Decimal | None = Field(default=None, ge=-180, le=180)
    is_active: bool | None = None


class CorrectionCreate(StrictModel):
    proposed_min_price: Decimal | None = Field(default=None, gt=0, le=Decimal("10000000"))
    proposed_max_price: Decimal | None = Field(default=None, gt=0, le=Decimal("10000000"))
    proposed_modal_price: Decimal = Field(gt=0, le=Decimal("10000000"))
    reason: str = Field(min_length=10, max_length=2000)

    @model_validator(mode="after")
    def prices_consistent(self):
        if self.proposed_min_price is not None and self.proposed_max_price is not None:
            if self.proposed_min_price > self.proposed_max_price:
                raise ValueError("Proposed minimum price cannot exceed maximum price.")
            if not (self.proposed_min_price <= self.proposed_modal_price <= self.proposed_max_price):
                raise ValueError("Proposed modal price must be between minimum and maximum.")
        return self


class CorrectionReview(StrictModel):
    decision: Literal["approved", "rejected"]
    review_note: str = Field(min_length=5, max_length=2000)


class AnomalyReview(StrictModel):
    status: Literal["reviewed", "dismissed", "open"]
    note: str = Field(default="", max_length=2000)


class ReportCreate(StrictModel):
    report_type: Literal[
        "daily_mandi_price",
        "weekly_market",
        "monthly_agricultural_market",
        "state_price_comparison",
        "commodity_price",
        "mandi_reporting_performance",
    ]
    format: Literal["csv", "xlsx", "pdf"] = "csv"
    state_id: int | None = Field(default=None, gt=0)
    district_id: int | None = Field(default=None, gt=0)
    commodity_id: int | None = Field(default=None, gt=0)
    limit: int = Field(default=5000, ge=1, le=50000)

