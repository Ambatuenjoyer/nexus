import unittest

from unraid.home_assistant import dashboard_action, dashboard_entities


class HomeAssistantDashboardTest(unittest.TestCase):
    def test_inventory_exposes_configured_entities_and_only_integration_names(self):
        config = {"controllableDevices": ["light.gaming", "lock.front"],
                  "statusEntities": ["binary_sensor.pc"],
                  "sceneSelectors": ["select.gaming"]}
        states = [
            {"entity_id": "light.gaming", "state": "off", "attributes": {"friendly_name": "Gaming light"}},
            {"entity_id": "binary_sensor.pc", "state": "on"},
            {"entity_id": "lock.front", "state": "locked"},
            {"entity_id": "sensor.gmail_email", "state": "private"},
            {"entity_id": "select.gaming", "attributes": {"options": ["None", "Blue"]}},
        ]
        result = dashboard_entities(config, lambda path: states if path == "/api/states" else {"components": ["google_mail", "http"]})
        self.assertEqual([(row["id"], row["controllable"]) for row in result["devices"]],
                         [("light.gaming", True), ("binary_sensor.pc", False)])
        self.assertEqual(result["scenes"], [{"id": "select.gaming:Blue", "name": "Blue"}])
        self.assertEqual(result["integrations"], [{"id": "google_mail", "name": "Gmail", "status": "Loaded"}])

    def test_only_allowlisted_entities_and_current_scene_options_can_change(self):
        requests = []

        def call(path, body=None):
            requests.append((path, body))
            return {"state": "on", "attributes": {"options": ["Blue"]}}

        config = {"controllableDevices": ["switch.gaming"], "sceneSelectors": ["select.gaming"]}
        with self.assertRaises(PermissionError):
            dashboard_action(config, call, "switch.other", "on")
        self.assertEqual(requests, [])
        self.assertEqual(dashboard_action(config, call, "switch.gaming", "on")["state"], "on")
        with self.assertRaises(PermissionError):
            dashboard_action(config, call, "select.gaming:Green", "activate")
        self.assertEqual(dashboard_action(config, call, "select.gaming:Blue", "activate")["state"], "activated")
        self.assertEqual(requests[-1], ("/api/services/select/select_option", {"entity_id": "select.gaming", "option": "Blue"}))
