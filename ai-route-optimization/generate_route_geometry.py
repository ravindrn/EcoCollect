
import requests
from generate_osrm_matrix import OSRM_URL


def generate_route_geometry(stops, depot):

    # Start from depot
    locations = [
        (depot["longitude"], depot["latitude"])
    ]

    # Add optimized collection stops
    for stop in stops:

        locations.append(
            (stop["longitude"], stop["latitude"])
        )

    # Return to depot
    locations.append(
        (depot["longitude"], depot["latitude"])
    )

    # Convert locations to OSRM format
    coordinates = ";".join(
        f"{lon},{lat}"
        for lon, lat in locations
    )

    # OSRM Route API
    url = (
        f"{OSRM_URL}/route/v1/driving/"
        f"{coordinates}"
    )

    response = requests.get(
        url,
        params={
            "overview": "full",
            "geometries": "geojson",
            "steps": "false"
        },
        timeout=60
    )

    response.raise_for_status()

    data = response.json()

    if data.get("code") != "Ok" or not data.get("routes"):
        raise RuntimeError(
            "OSRM route geometry generation failed"
        )

    route = data["routes"][0]

    return {
        "geometry": route["geometry"],
        "road_distance_km": round(
            route["distance"] / 1000, 2
        ),
        "road_duration_minutes": round(
            route["duration"] / 60, 2
        )
    }
