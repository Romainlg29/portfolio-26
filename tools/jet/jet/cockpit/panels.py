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
    # The control's node, without prefix, when it moves; else it is scenery
    control: str = None
    # What stands on either side of a toggle, away from the pilot first
    ends: tuple = ()
    size: float = 1.0
    # Where the eye looks down on a knob, it hides what is written below it
    is_label_above: bool = False


@dataclass(frozen=True)
class Panel:
    width: float
    length: float
    title: str = ""
    items: tuple = ()
    # Extra marks, as `legends.Cell` takes them
    marks: tuple = field(default=())


KEYS = ("1", "2", "3", "BIT", "4", "5", "6", "MRK", "7", "8", "9", "CLR", "-", "0", ".", "ENT")

PANELS = {
    "engine_start": Panel(
        0.200,
        0.112,
        "ENGINE START",
        (
            Item("button", -0.068, 0.018, "APU", "Btn_Console_L_01"),
            Item("button", -0.036, 0.018, "ENG START", "Btn_Console_L_02"),
            Item("button", -0.004, 0.018, "LIGHTS", "Btn_Console_L_03"),
            Item("knob", 0.052, 0.012, "CONSOLE LT", size=1.1),
            Item("toggle", -0.068, -0.030, "IGN", ends=("NORM", "OFF")),
            Item("toggle", -0.036, -0.030, "ECU", ends=("PRI", "SEC")),
            Item("toggle", -0.004, -0.030, "FUEL BST", ends=("AUTO", "OFF")),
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
            Item("key", (column - 1.5) * 0.0205, 0.024 - row * 0.0195, KEYS[row * 4 + column])
            for row in range(4)
            for column in range(4)
        ),
    ),
    "trim": Panel(
        0.082,
        0.112,
        "TRIM",
        (
            Item("knob", -0.017, 0.018, "ROLL", size=0.8),
            Item("knob", 0.019, 0.018, "YAW", size=0.8),
            Item("toggle", -0.017, -0.030, "A/P", ends=("ON", "DISC")),
            Item("toggle", 0.019, -0.030, "FCS", ends=("RESET", "NORM")),
        ),
    ),
    "power": Panel(
        0.058,
        0.316,
        "ELEC",
        (
            Item("toggle", 0.0, 0.108, "BATT", ends=("ON", "OFF")),
            Item("toggle", 0.0, 0.062, "GEN 1", ends=("ON", "OFF")),
            Item("toggle", 0.0, 0.016, "GEN 2", ends=("ON", "OFF")),
            Item("toggle", 0.0, -0.030, "ANTI ICE", ends=("AUTO", "OFF")),
            Item("knob", 0.0, -0.078, "FLOOD", size=0.9),
            Item("lamp", -0.012, -0.130, "BUS A"),
            Item("lamp", 0.012, -0.130, "BUS B"),
        ),
    ),
    "lights": Panel(
        0.126,
        0.090,
        "EXT LIGHTS",
        (
            Item("knob", -0.040, 0.006, "NAV", size=0.9),
            Item("knob", -0.004, 0.006, "FORM", size=0.9),
            Item("toggle", 0.036, 0.004, "STROBE", ends=("ON", "OFF")),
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
        "ARMAMENT",
        (
            Item("guard", -0.064, 0.006, "MASTER ARM", "MasterArm_R"),
            Item("knob", 0.064, 0.030, "COM 1", "Knob_Console_R_01"),
            Item("knob", 0.064, -0.026, "COM 2", "Knob_Console_R_02"),
            Item("toggle", -0.022, 0.024, "CHAFF", ends=("AUTO", "OFF")),
            Item("toggle", 0.014, 0.024, "FLARE", ends=("AUTO", "OFF")),
            Item("toggle", -0.022, -0.030, "ECM", ends=("XMIT", "STBY")),
            Item("toggle", 0.014, -0.030, "LASER", ends=("ARM", "SAFE")),
            Item("lamp", -0.078, -0.049, "SAFE"),
            Item("lamp", -0.050, -0.049, "ARM"),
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
            Item("knob", 0.054, 0.014, "CABIN TEMP", size=1.1),
            Item("toggle", -0.068, -0.032, "PRESS", ends=("NORM", "DUMP")),
            Item("toggle", -0.036, -0.032, "DEFOG", ends=("HI", "LO")),
            Item("toggle", -0.004, -0.032, "SUIT", ends=("AUTO", "OFF")),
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
            Item("knob", -0.058, 0.010, "FLOW", size=1.3),
            Item("knob", 0.002, 0.010, "MIXTURE", size=1.3),
            Item("toggle", 0.052, 0.012, "SUPPLY", ends=("ON", "OFF")),
            Item("toggle", 0.052, -0.034, "EMERG", ends=("100%", "NORM")),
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
