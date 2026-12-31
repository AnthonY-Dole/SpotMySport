from fastapi import APIRouter

from app.api.routes.cities import router as cities_router
from app.api.routes.contributions import router as contributions_router
from app.api.routes.health import router as health_router
from app.api.routes.meta import router as meta_router
from app.api.routes.places import router as places_router

router = APIRouter()
router.include_router(health_router)
router.include_router(meta_router)
router.include_router(cities_router)
router.include_router(places_router)
router.include_router(contributions_router)
