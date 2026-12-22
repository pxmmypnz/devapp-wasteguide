"""The ONE list of domains. To add a domain, create its package (copy any existing one) and add it here.

Each domain package exports: SCHEMA (str), MIGRATIONS (list), ROUTES (list of core.http.Route).
Order matters only for MIGRATIONS (run in this order) and for routes with the same method and path (first wins)."""
from .. import bins, checks, dashboard, demo, reports, scans, settings, staff, wallet, waste_types

DOMAINS = [scans, bins, reports, checks, dashboard, staff, settings, wallet, demo, waste_types]
