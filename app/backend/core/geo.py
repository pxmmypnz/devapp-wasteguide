"""Coordinates: input checks, distance, and which named area a point is in."""
import math

from .config import ApiError

OTHER_AREA = "Other area"


def clean_point(lat, lng, required=False):
    """Return (lat, lng) as floats, or (None, None) when both are missing and not required."""
    if lat is None and lng is None and not required:
        return None, None
    try:
        lat, lng = float(lat), float(lng)
    except (TypeError, ValueError):
        raise ApiError(400, "lat and lng must be numbers")
    if not (-90 <= lat <= 90 and -180 <= lng <= 180):
        raise ApiError(400, "lat/lng out of range")
    return round(lat, 6), round(lng, 6)


def distance_m(lat1, lng1, lat2, lng2):
    """Great-circle distance in metres."""
    r = 6_371_000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def area_for(cfg, lat, lng):
    """The named location (config.location_areas) a point falls in, for the dashboard. Others go to OTHER_AREA."""
    if lat is None:
        return OTHER_AREA
    best, best_d = OTHER_AREA, None
    for name, a in cfg.get("location_areas", {}).items():
        d = distance_m(lat, lng, a["lat"], a["lng"])
        if d <= a.get("radius_m", 1500) and (best_d is None or d < best_d):
            best, best_d = name, d
    return best
