"""Validate the resolved production model without printing environment values."""
import json
import sys

APPS = {
    "userservice", "tripservice", "expensesservice", "weatherservice",
    "currencyservice", "botservice", "notificationservice", "frontend",
}


def check(model):
    services = model["services"]
    assert model["name"] == "travelapp", "Production volume namespace changed"
    assert APPS <= services.keys(), "Missing application service"
    image_tags = set()
    for name, service in services.items():
        assert "build" not in service, f"Server would build {name}"
        if name in APPS:
            image = service["image"]
            assert image.startswith("ghcr.io/") and f"/{name}:" in image
            image_tags.add(image.rsplit(":", 1)[1])
        if name != "frontend":
            assert not service.get("ports"), f"Unexpected published port: {name}"
    assert len(image_tags) == 1, "Application images belong to different releases"
    ports = services["frontend"]["ports"]
    assert len(ports) == 1 and ports[0]["host_ip"] == "127.0.0.1"
    assert ports[0]["target"] == 80
    assert services["frontend"]["environment"]["SITE_ACCESS_ENABLED"] == services["userservice"]["environment"]["SITE_ACCESS_ENABLED"]
    assert len(model["volumes"]) == 7, "Persistent storage definitions changed"


if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf-8") as source:
        check(json.load(source))
    print("Production Compose validated: 8 release images; only local frontend port exposed")
