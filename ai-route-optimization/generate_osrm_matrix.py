
import requests
import os

OSRM_URL = os.getenv(
    "OSRM_URL",
    "https://router.project-osrm.org"
).rstrip("/")


def generate_osrm_matrix(bins, depot):

    if not bins:
        raise ValueError("No bins available for collection")

    # Depot is the first location
    locations = [
        (depot["latitude"], depot["longitude"])
    ]

    # Add bin locations
    for bin_data in bins:
        locations.append(
            (
                bin_data["latitude"],
                bin_data["longitude"]
            )
        )

    # OSRM requires longitude,latitude
    coordinates = ";".join(
        f"{lon},{lat}"
        for lat, lon in locations
    )

    # OSRM Table API
    url = (
        f"{OSRM_URL}/table/v1/driving/"
        f"{coordinates}"
    )

    response = requests.get(
        url,
        params={"annotations": "distance,duration"},
        timeout=60
    )

    response.raise_for_status()

    data = response.json()

    if data.get("code") != "Ok":
        raise RuntimeError(
            f"OSRM error: {data.get('message', data.get('code'))}"
        )

    distance_matrix = data["distances"]
    duration_matrix = data["durations"]

    # Check unreachable locations
    for matrix in [distance_matrix, duration_matrix]:
        if any(
            value is None
            for row in matrix
            for value in row
        ):
            raise ValueError(
                "Some locations are unreachable"
            )

    # Location IDs in matrix order
    location_ids = ["DEPOT"] + [
        bin_data["bin_id"]
        for bin_data in bins
    ]

    return {
        "location_ids": location_ids,
        "total_locations": len(locations),
        "distance_matrix": distance_matrix,
        "duration_matrix": duration_matrix
    }
