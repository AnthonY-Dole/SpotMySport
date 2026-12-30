from app.services.map import cell_bounds, cell_index, grid_cell_size


def test_grid_cell_size_at_zoom_8() -> None:
    assert grid_cell_size(8) == 1.40625


def test_cell_index_and_bounds_contain_point() -> None:
    lon, lat = 4.8357, 45.764
    ix, iy = cell_index(lon, lat, 12)
    min_lon, min_lat, max_lon, max_lat = cell_bounds(ix, iy, 12)
    assert min_lon <= lon < max_lon
    assert min_lat <= lat < max_lat


def test_cell_index_is_stable() -> None:
    ix, iy = cell_index(4.8357, 45.764, 12)
    assert (ix, iy) == (55, 520)


def test_cell_index_handles_negative_coordinates() -> None:
    ix, iy = cell_index(-61.5, 16.25, 10)
    min_lon, min_lat, max_lon, max_lat = cell_bounds(ix, iy, 10)
    assert min_lon <= -61.5 < max_lon
    assert min_lat <= 16.25 < max_lat
