import re

HA_ROUTE = "/v1/server/home-assistant"
INTEGRATIONS = {
    "google_mail": "Gmail", "govee": "Govee lights", "youtube": "YouTube",
    "jellyfin": "Jellyfin", "nextcloud": "Nextcloud", "alexa_devices": "Alexa",
    "google_translate": "Google Translate", "steam_online": "Steam Online",
    "google_calendar": "Google Calendar", "mobile_app": "Mobile App", "ipp": "IPP printing",
    "androidtv_remote": "Android TV Remote", "cast": "Google Cast", "upnp": "UPnP",
    "met": "Met.no weather", "radio_browser": "Radio Browser", "shopping_list": "Shopping List",
}


def entities(config, field, domains):
    values = config.get(field, [])
    if not isinstance(values, list):
        raise ValueError("Invalid Home Assistant allowlist")
    return {value for value in values if isinstance(value, str)
            and re.fullmatch(r"[a-z0-9_]+\.[a-z0-9_]+", value)
            and value.partition(".")[0] in domains}


def dashboard_entities(config, call):
    permitted = entities(config, "controllableDevices", {"switch", "light", "fan", "input_boolean"})
    observed = entities(config, "statusEntities", {"binary_sensor", "sensor", "automation"})
    scene_ids = entities(config, "scenes", {"scene"})
    selects = entities(config, "sceneSelectors", {"select"})
    devices, scenes = [], []
    for data in call("/api/states"):
        entity = data.get("entity_id")
        if entity not in permitted | observed | scene_ids | selects:
            continue
        attributes = data.get("attributes") or {}
        name = str(attributes.get("friendly_name") or entity)
        if entity in selects:
            for option in attributes.get("options", []):
                if isinstance(option, str) and 0 < len(option) <= 120 and option.lower() != "none":
                    scenes.append({"id": entity + ":" + option, "name": option})
        elif entity in scene_ids:
            scenes.append({"id": entity, "name": name})
        else:
            devices.append({"id": entity, "name": name, "state": data.get("state"), "controllable": entity in permitted})
    components = call("/api/config").get("components", [])
    integrations = [{"id": key, "name": name, "status": "Loaded"}
                    for key, name in INTEGRATIONS.items() if key in components]
    return {"devices": devices, "scenes": scenes, "integrations": integrations}


def dashboard_action(config, call, entity, state):
    if not isinstance(entity, str):
        raise ValueError("Invalid entity")
    if state in ("on", "off") and entity in entities(config, "controllableDevices", {"switch", "light", "fan", "input_boolean"}):
        domain = entity.partition(".")[0]
        call("/api/services/" + domain + "/turn_" + state, {"entity_id": entity})
        return {"id": entity, "state": call("/api/states/" + entity)["state"]}
    if state == "activate":
        if entity in entities(config, "scenes", {"scene"}):
            call("/api/services/scene/turn_on", {"entity_id": entity})
            return {"id": entity, "state": "activated"}
        selector, separator, option = entity.partition(":")
        if separator and selector in entities(config, "sceneSelectors", {"select"}):
            options = call("/api/states/" + selector)["attributes"].get("options", [])
            if option in options and 0 < len(option) <= 120 and option.lower() != "none":
                call("/api/services/select/select_option", {"entity_id": selector, "option": option})
                return {"id": entity, "state": "activated"}
    raise PermissionError("This Home Assistant action is unavailable")
