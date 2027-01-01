"""Prices by region: the postal code of the building chooses them, and nobody but an administrator reads them."""

from test_lite import QUANTITIES


def test_the_postal_code_chooses_the_prices_of_its_region(admin, sign_in):
    agent = sign_in("lite_user")[1]
    region = {"name": "Quebec", "postal": ["G", "H", "J"], "building": 100, "slab": 10, "source": "Builder A", "on": "2027-01-04"}
    city = {"name": "Montreal", "postal": ["H2"], "building": 200, "freight": 50, "source": "Builder B"}
    rates = {"racking": {"Single Selective": 100}, "building": 50, "slab": 5, "dock_door": 1000, "freight": 0, "below": 0, "above": 0}
    assert admin.put("/api/lite/rates", json=rates | {"regions": [region, city]}).status_code == 200
    ask = lambda code: agent.post("/api/lite/estimate", json=QUANTITIES | {"new_building": True, "postal_code": code}).json()  # noqa: E731
    low = lambda answer: {section["id"]: section["low"] for section in answer["sections"]}  # noqa: E731
    assert ask("")["region"] is None and low(ask(""))["building"] == low(ask("V5K 0A1"))["building"] == 2_500_000
    quebec, montreal = ask("g1k 4s5"), ask("H2X-1Y4")
    assert quebec["region"] == {"name": "Quebec", "source": "Builder A", "on": "2027-01-04"}
    assert (low(quebec)["building"], low(quebec)["slab"]) == (5_000_000, 500_000)
    # The longest start wins; what a region has no price for is the general one.
    assert montreal["region"]["name"] == "Montreal"
    assert (low(montreal)["building"], low(montreal)["slab"], low(montreal)["racking"]) == (10_000_000, 250_000, 150_000)
    assert low(montreal)["doors"] == low(ask(""))["doors"]
    for wrong in ([region, region], [region | {"postal": ["12"]}], [region | {"postal": []}], [region | {"on": "soon"}]):
        assert admin.put("/api/lite/rates", json=rates | {"regions": wrong}).status_code == 422
