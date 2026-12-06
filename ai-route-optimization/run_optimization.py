
from filter_bins import filter_bins
from generate_osrm_matrix import generate_osrm_matrix
from optimize_routes import optimize_routes
from generate_route_geometry import generate_route_geometry


def run_optimization(bins, tractors, collection_day, depot):

    # Step 1: Filter bins and tractors
    filtered_data = filter_bins(
        bins,
        tractors,
        collection_day
    )

    selected_bins = filtered_data["bins"]
    available_tractors = filtered_data["tractors"]

    # Step 2: Check selected bins
    if not selected_bins:
        return {
            "success": True,
            "message": "No bins require collection",
            "collection_day": collection_day,
            "zone_id": filtered_data["zone_id"],
            "total_bins": 0,
            "tractors_used": 0,
            "total_distance_km": 0,
            "total_weight_kg": 0,
            "routes": []
        }

    # Step 3: Check available tractors
    if not available_tractors:
        return {
            "success": False,
            "error": "No available tractors",
            "routes": []
        }

    # Step 4: Generate OSRM matrix
    matrix_data = generate_osrm_matrix(
        selected_bins,
        depot
    )

    # Step 5: Optimize routes
    result = optimize_routes(
        selected_bins,
        available_tractors,
        matrix_data
    )

    if not result["success"]:
        return result

    # Step 6: Generate geometry for each tractor
    for route in result["routes"]:

        geometry_data = generate_route_geometry(
            route["stops"],
            depot
        )

        route.update(geometry_data)

        # Recheck actual road distance
        if route["road_distance_km"] > route["max_distance_km"]:
            return {
                "success": False,
                "error": (
                    f"Road distance exceeds limit for "
                    f"{route['tractor_id']}"
                ),
                "routes": []
            }

    # Step 7: Add collection information
    result["collection_day"] = collection_day
    result["zone_id"] = filtered_data["zone_id"]
    result["total_selected_bins"] = len(selected_bins)
    result["total_available_tractors"] = len(
        available_tractors
    )
    result["depot"] = depot

    result["total_road_distance_km"] = round(
        sum(
            route["road_distance_km"]
            for route in result["routes"]
        ),
        2
    )

    return result
