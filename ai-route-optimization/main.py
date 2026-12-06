
from fastapi import FastAPI, HTTPException
from requests.exceptions import RequestException

from schemas import OptimizationRequest
from run_optimization import run_optimization


app = FastAPI(
    title="EcoCollect Route Optimization API",
    description="Route optimization using OSRM and Google OR-Tools",
    version="1.0.0"
)


# Home endpoint
@app.get("/")
def home():
    return {
        "service": "EcoCollect Route Optimization",
        "status": "running"
    }


# Health check endpoint
@app.get("/health")
def health_check():
    return {
        "status": "healthy"
    }


# Route optimization endpoint
@app.post("/api/optimize")
def optimize(request: OptimizationRequest):

    try:

        data = request.model_dump()

        result = run_optimization(
            bins=data["bins"],
            tractors=data["tractors"],
            collection_day=data["collection_day"],
            depot=data["depot"]
        )

        if not result["success"]:
            raise HTTPException(
                status_code=422,
                detail=result["error"]
            )

        return result

    except HTTPException:
        raise

    except RequestException:
        raise HTTPException(
            status_code=502,
            detail="OSRM service request failed"
        )

    except ValueError as error:
        raise HTTPException(
            status_code=422,
            detail=str(error)
        )

    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Route optimization failed"
        )
