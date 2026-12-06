
import math
from ortools.constraint_solver import pywrapcp
from ortools.constraint_solver import routing_enums_pb2


def optimize_routes(bins, tractors, matrix_data):

    # Validate input
    if not bins:
        return {
            "success": True,
            "total_bins": 0,
            "tractors_used": 0,
            "total_distance_km": 0,
            "routes": []
        }

    if not tractors:
        raise ValueError("No available tractors")

    # Check matrix location order
    expected_ids = ["DEPOT"] + [
        b["bin_id"] for b in bins
    ]

    if matrix_data["location_ids"] != expected_ids:
        raise ValueError("Distance matrix location mismatch")

    # Distance matrix in meters
    distance_matrix = [
        [math.ceil(value) for value in row]
        for row in matrix_data["distance_matrix"]
    ]

    # Duration matrix in seconds
    duration_matrix = matrix_data["duration_matrix"]

    # Bin weights in grams
    demands = [0] + [
        math.ceil(b["weight_kg"] * 1000)
        for b in bins
    ]

    # Tractor capacities in grams
    vehicle_capacities = [
        math.floor(t["max_capacity_kg"] * 1000)
        for t in tractors
    ]

    # Tractor maximum distances in meters
    vehicle_max_distances = [
        math.floor(t["max_distance_km"] * 1000)
        for t in tractors
    ]

    num_locations = len(distance_matrix)
    num_vehicles = len(tractors)
    depot_index = 0

    # Create routing manager
    manager = pywrapcp.RoutingIndexManager(
        num_locations,
        num_vehicles,
        depot_index
    )

    routing = pywrapcp.RoutingModel(manager)

    # Distance callback
    def distance_callback(from_index, to_index):

        from_node = manager.IndexToNode(from_index)
        to_node = manager.IndexToNode(to_index)

        return distance_matrix[from_node][to_node]

    transit_callback_index = (
        routing.RegisterTransitCallback(
            distance_callback
        )
    )

    routing.SetArcCostEvaluatorOfAllVehicles(
        transit_callback_index
    )

    # Weight callback
    def demand_callback(from_index):

        from_node = manager.IndexToNode(from_index)

        return demands[from_node]

    demand_callback_index = (
        routing.RegisterUnaryTransitCallback(
            demand_callback
        )
    )

    # Capacity constraint
    routing.AddDimensionWithVehicleCapacity(
        demand_callback_index,
        0,
        vehicle_capacities,
        True,
        "Capacity"
    )

    # Maximum distance constraint
    routing.AddDimensionWithVehicleCapacity(
        transit_callback_index,
        0,
        vehicle_max_distances,
        True,
        "Distance"
    )

    # Prioritize fewer tractors
    fixed_cost = sum(vehicle_max_distances) + 1

    routing.SetFixedCostOfAllVehicles(fixed_cost)

    # Search parameters
    search_parameters = (
        pywrapcp.DefaultRoutingSearchParameters()
    )

    search_parameters.first_solution_strategy = (
        routing_enums_pb2.FirstSolutionStrategy
        .PATH_CHEAPEST_ARC
    )

    search_parameters.local_search_metaheuristic = (
        routing_enums_pb2.LocalSearchMetaheuristic
        .GUIDED_LOCAL_SEARCH
    )

    search_parameters.time_limit.seconds = 30

    # Run optimization
    solution = routing.SolveWithParameters(
        search_parameters
    )

    if solution is None:
        return {
            "success": False,
            "error": "No feasible solution found",
            "routes": []
        }

    # Extract optimized routes
    routes = []
    total_distance_m = 0
    total_weight_kg = 0
    total_assigned_bins = 0

    for vehicle_id in range(num_vehicles):

        if not routing.IsVehicleUsed(
            solution, vehicle_id
        ):
            continue

        tractor = tractors[vehicle_id]

        index = routing.Start(vehicle_id)

        stops = []
        route_distance = 0
        route_duration = 0
        route_weight = 0
        stop_order = 1

        while not routing.IsEnd(index):

            node = manager.IndexToNode(index)

            if node != 0:

                bin_data = bins[node - 1]

                route_weight += bin_data["weight_kg"]

                stops.append({
                    "stop_order": stop_order,
                    "bin_id": bin_data["bin_id"],
                    "latitude": bin_data["latitude"],
                    "longitude": bin_data["longitude"],
                    "weight_kg": bin_data["weight_kg"],
                    "priority": bin_data["priority"]
                })

                stop_order += 1

            next_index = solution.Value(
                routing.NextVar(index)
            )

            next_node = manager.IndexToNode(
                next_index
            )

            route_distance += (
                distance_matrix[node][next_node]
            )

            route_duration += (
                duration_matrix[node][next_node]
            )

            index = next_index

        total_distance_m += route_distance
        total_weight_kg += route_weight
        total_assigned_bins += len(stops)

        routes.append({
            "tractor_id": tractor["tractor_id"],
            "total_bins": len(stops),
            "total_weight_kg": round(route_weight, 2),
            "route_distance_km": round(
                route_distance / 1000, 2
            ),
            "estimated_travel_time_minutes": round(
                route_duration / 60, 2
            ),
            "max_capacity_kg": tractor[
                "max_capacity_kg"
            ],
            "max_distance_km": tractor[
                "max_distance_km"
            ],
            "stops": stops
        })

    # Final JSON-compatible result
    return {
        "success": True,
        "total_bins": total_assigned_bins,
        "tractors_used": len(routes),
        "total_distance_km": round(
            total_distance_m / 1000, 2
        ),
        "total_weight_kg": round(
            total_weight_kg, 2
        ),
        "routes": routes
    }
