
ZONE_DAY = {
    "ZONE_A": 1,
    "ZONE_B": 2,
    "ZONE_C": 3,
    "ZONE_D": 4,
    "ZONE_E": 5
}


def filter_bins(bins, tractors, collection_day):

    # Find the zone for the selected day
    today_zone = next(
        (
            zone for zone, day in ZONE_DAY.items()
            if day == collection_day
        ),
        None
    )

    if today_zone is None:
        raise ValueError("Invalid collection day")

    # Filter bins
    today_bins = [
        bin_data for bin_data in bins
        if bin_data["zone_id"] == today_zone
        and bin_data["collection_day"] == collection_day
        and bin_data["collection_status"] == "PENDING"
        and bin_data["fill_percentage"] > 30
    ]

    # Filter available tractors
    available_tractors = [
        tractor for tractor in tractors
        if tractor["availability_status"] == "AVAILABLE"
    ]

    # Return filtered data
    return {
        "collection_day": collection_day,
        "zone_id": today_zone,
        "total_bins": len(today_bins),
        "total_available_tractors": len(available_tractors),
        "bins": today_bins,
        "tractors": available_tractors
    }
