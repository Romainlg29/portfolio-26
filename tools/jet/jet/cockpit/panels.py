"""What is on every control panel: one list both the legends and the parts
standing on them are made from, so they cannot disagree.

Metres from each panel's middle, x to the right and y away from the pilot.
"""

from dataclasses import dataclass, field


@dataclass(frozen=True)
class Item:
    # knob, toggle, button, lamp, key or guard
    kind: str
    x: float
    y: float
    label: str = ""
    # The control's node, without prefix, for all that moves
    control: str = None
    # What stands on either side of a toggle, away from the pilot first
    ends: tuple = ()
    size: float = 1.0
    # Where the eye looks down on a knob, it hides what is written below it
    is_label_above: bool = False
    # And a lever pushed away from the pilot, what is written ahead of it
    is_label_below: bool = False
    # Where it stands before anyone moves it, in degrees
    rest: float = 0


@dataclass(frozen=True)
class Panel:
    width: float
    length: float
    title: str = ""
    items: tuple = ()
    # Extra marks, as `legends.Cell` takes them
    marks: tuple = field(default=())


# A toggle's two ends: away from the pilot is on
ON, OFF = -25, 25

KEYS = ("1", "2", "3", "BIT", "4", "5", "6", "MRK", "7", "8", "9", "CLR", "-", "0", ".", "ENT")
# What a node's name cannot be made of
KEY_NAMES = {"-": "Dash", ".": "Point"}

# Print that says stop
RED = (0.55, 0.035, 0.02)


def _key(index):
    return f"Btn_Keypad_L_{KEY_NAMES.get(KEYS[index], KEYS[index])}"


PANELS = {
    "engine_start": Panel(
        0.200,
        0.112,
        "ENGINE START",
        (
            Item("button", -0.068, 0.018, "APU", "Btn_Console_L_01"),
            Item("button", -0.036, 0.018, "ENG START", "Btn_Console_L_02"),
            Item("button", -0.004, 0.018, "LIGHTS", "Btn_Console_L_03"),
            Item("knob", 0.052, 0.012, "CONSOLE LT", "Knob_ConsoleLight_L", size=1.1, rest=40),
            Item("toggle", -0.068, -0.030, "IGN", "Ignition_L", ("NORM", "OFF"), rest=ON),
            Item("toggle", -0.036, -0.030, "ECU", "EngineControl_L", ("PRI", "SEC"), rest=ON),
            Item("toggle", -0.004, -0.030, "FUEL BST", "FuelBoost_L", ("AUTO", "OFF"), rest=ON),
            Item("lamp", 0.034, -0.034, "RUN"),
            Item("lamp", 0.056, -0.034, "GEN"),
            Item("lamp", 0.078, -0.034, "HYD"),
        ),
    ),
    "data_entry": Panel(
        0.112,
        0.112,
        "DATA ENTRY",
        tuple(
            Item("key", (column - 1.5) * 0.0205, 0.024 - row * 0.0195, KEYS[row * 4 + column], _key(row * 4 + column))
            for row in range(4)
            for column in range(4)
        ),
    ),
    "trim": Panel(
        0.082,
        0.112,
        "TRIM",
        (
            Item("knob", -0.017, 0.018, "ROLL", "Knob_TrimRoll_L", size=0.8),
            Item("knob", 0.019, 0.018, "YAW", "Knob_TrimYaw_L", size=0.8),
            Item("toggle", -0.017, -0.030, "A/P", "Autopilot_L", ("ON", "DISC"), rest=OFF),
            Item("toggle", 0.019, -0.030, "FCS", "FlightControls_L", ("RESET", "NORM"), rest=OFF),
        ),
    ),
    "power": Panel(
        0.058,
        0.316,
        "ELEC",
        (
            # On the ground: fed through the cables, all of its own switched off
            Item(
                "toggle", -0.0145, 0.106, "BATT", "Battery_L", ("ON", "OFF"), size=1.3,
                is_label_below=True, rest=OFF,
            ),
            Item(
                "toggle", 0.0145, 0.106, "EXT PWR", "ExternalPower_L", ("ON", "OFF"), size=1.3,
                is_label_below=True, rest=ON,
            ),
            Item(
                "toggle", -0.0145, 0.036, "ENG 1", "Engine_01_L", ("RUN", "OFF"), size=1.3,
                is_label_below=True, rest=OFF,
            ),
            Item(
                "toggle", 0.0145, 0.036, "ENG 2", "Engine_02_L", ("RUN", "OFF"), size=1.3,
                is_label_below=True, rest=OFF,
            ),
            Item(
                "toggle", -0.0145, -0.032, "GEN 1", "Generator_01_L", ("ON", "OFF"),
                is_label_below=True, rest=ON,
            ),
            Item(
                "toggle", 0.0145, -0.032, "GEN 2", "Generator_02_L", ("ON", "OFF"),
                is_label_below=True, rest=ON,
            ),
            Item(
                "toggle", -0.0145, -0.078, "A/ICE", "AntiIce_L", ("AUTO", "OFF"),
                is_label_below=True, rest=ON,
            ),
            Item("knob", 0.0135, -0.078, "FLOOD", "Knob_FloodLight_L", size=0.8, rest=-30),
            Item("lamp", -0.012, -0.130, "BUS A"),
            Item("lamp", 0.012, -0.130, "BUS B"),
        ),
        (
            ("box", 0.0, 0.0330, 0.0535, 0.064, 0.003, 0.0006),
            ("line", -0.022, -0.110, 0.022, -0.110, 0.0004),
        ),
    ),
    "lights": Panel(
        0.126,
        0.090,
        "EXT LIGHTS",
        (
            Item("knob", -0.040, 0.006, "NAV", "Knob_NavigationLight_L", size=0.9, rest=-60),
            Item("knob", -0.004, 0.006, "FORM", "Knob_FormationLight_L", size=0.9, rest=75),
            Item("toggle", 0.036, 0.004, "STROBE", "Strobe_L", ("ON", "OFF"), rest=OFF),
            Item("lamp", -0.040, -0.030, "ON"),
        ),
    ),
    "emergency": Panel(
        0.134,
        0.150,
        "EMERGENCY",
        (
            Item("guard", 0.043, 0.006, "EMER JETT", "Console_L_01"),
            Item("guard", 0.000, 0.006, "FUEL DUMP", "Console_L_02"),
            Item("guard", -0.043, 0.006, "ENG MASTER", "Console_L_03"),
            Item("lamp", 0.043, -0.049, "JETT"),
            Item("lamp", 0.0, -0.049, "DUMP"),
            Item("lamp", -0.043, -0.049, "MASTER"),
        ),
    ),
    "gear": Panel(
        0.050,
        0.150,
        "GEAR",
        (
            Item("lamp", 0.014, -0.012, "NOSE"),
            Item("lamp", 0.014, -0.032, "LEFT"),
            Item("lamp", 0.014, -0.052, "RIGHT"),
        ),
        (("text", 0.014, 0.046, "UP", 0.0036), ("text", 0.012, 0.012, "DOWN", 0.0032)),
    ),
    "arming": Panel(
        0.188,
        0.150,
        "",
        (
            Item("guard", -0.060, 0.010, "MASTER ARM", "MasterArm_R"),
            Item("knob", 0.066, 0.026, "COM 1", "Knob_Console_R_01"),
            Item("knob", 0.066, -0.030, "COM 2", "Knob_Console_R_02"),
            Item("toggle", -0.018, 0.020, "CHAFF", "Chaff_R", ("AUTO", "OFF"), rest=OFF),
            Item("toggle", 0.018, 0.020, "FLARE", "Flare_R", ("AUTO", "OFF"), rest=OFF),
            Item("toggle", -0.018, -0.034, "ECM", "Jammer_R", ("XMIT", "STBY"), rest=OFF),
            Item("toggle", 0.018, -0.034, "LASER", "Laser_R", ("ARM", "SAFE"), rest=OFF),
            Item("lamp", -0.071, -0.054, "SAFE"),
            Item("lamp", -0.049, -0.054, "ARM"),
        ),
        (
            ("text", 0.028, 0.0605, "ARMAMENT", 0.0044),
            ("text", -0.060, 0.0670, "MASTER ARM", 0.0052),
            ("text", -0.060, 0.0585, "ARM", 0.0042, RED),
            ("text", -0.060, -0.0395, "SAFE", 0.0042),
            ("line", -0.0335, 0.066, -0.0335, -0.066, 0.0005),
        ),
    ),
    "stick_base": Panel(
        0.200,
        0.158,
        "",
        (),
        (
            ("box", 0.017, 0.0, 0.128, 0.128, 0.012, 0.0005),
            ("text", 0.017, 0.0695, "NOSE DOWN", 0.0030),
            ("text", 0.017, -0.0695, "NOSE UP", 0.0030),
            ("text", -0.074, 0.050, "FCS", 0.0044),
            ("text", -0.074, 0.040, "SIDE STICK", 0.0030),
            ("text", -0.074, 0.030, "FORCE SENSE", 0.0026),
        ),
    ),
    "environment": Panel(
        0.200,
        0.118,
        "ENVIRONMENT",
        (
            Item("button", -0.068, 0.020, "O2", "Btn_Console_R_01"),
            Item("button", -0.036, 0.020, "ECS", "Btn_Console_R_02"),
            Item("button", -0.004, 0.020, "RADAR", "Btn_Console_R_03"),
            Item("knob", 0.054, 0.014, "CABIN TEMP", "Knob_CabinTemperature_R", size=1.1, rest=20),
            Item("toggle", -0.068, -0.032, "PRESS", "Pressurization_R", ("NORM", "DUMP"), rest=ON),
            Item("toggle", -0.036, -0.032, "DEFOG", "Defog_R", ("HI", "LO"), rest=OFF),
            Item("toggle", -0.004, -0.032, "SUIT", "SuitVent_R", ("AUTO", "OFF"), rest=ON),
            Item("lamp", 0.034, -0.036, "O2 LOW"),
            Item("lamp", 0.056, -0.036, "CABIN"),
            Item("lamp", 0.078, -0.036, "ECS"),
        ),
    ),
    "oxygen": Panel(
        0.200,
        0.112,
        "OXYGEN REGULATOR",
        (
            Item("knob", -0.058, 0.010, "FLOW", "Knob_OxygenFlow_R", size=1.3, rest=-45),
            Item("knob", 0.002, 0.010, "MIXTURE", "Knob_OxygenMixture_R", size=1.3, rest=30),
            Item("toggle", 0.052, 0.012, "SUPPLY", "OxygenSupply_R", ("ON", "OFF"), rest=ON),
            Item("toggle", 0.052, -0.034, "EMERG", "OxygenEmergency_R", ("100%", "NORM"), rest=OFF),
            Item("lamp", -0.058, -0.038, "FLOW"),
            Item("lamp", 0.002, -0.038, "PRESS"),
        ),
    ),
    "display_pod": Panel(
        0.292,
        0.098,
        "",
        (
            Item("button", -0.128, 0.004, "MENU", "Btn_Panel_C_01"),
            Item("button", -0.090, 0.004, "NAV", "Btn_Panel_C_02"),
            Item("button", 0.090, 0.004, "WPN", "Btn_Panel_C_03"),
            Item("button", 0.128, 0.004, "SYS", "Btn_Panel_C_04"),
        ),
        (("text", 0.0, -0.0452, "STANDBY", 0.0028),),
    ),
    # On housings of their own at the pod's ends
    "display_knob": Panel(
        0.050, 0.050, "", (Item("knob", 0.0, -0.005, "DISP BRT", "Knob_Panel_C_01", is_label_above=True),)
    ),
    "volume_knob": Panel(
        0.050, 0.050, "", (Item("knob", 0.0, -0.005, "COM VOL", "Knob_Panel_C_02", is_label_above=True),)
    ),
}
