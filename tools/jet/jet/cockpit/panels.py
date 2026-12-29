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
    # What a toggle's two ends are called, away from the pilot first
    ends: tuple = ()
    size: float = 1.0
    # Where the eye looks down on a knob, it hides what is written below it
    is_label_above: bool = False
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

# Print for what is not to be done lightly
AMBER = (0.80, 0.36, 0.03)


def _key(index):
    return f"Btn_Keypad_L_{KEY_NAMES.get(KEYS[index], KEYS[index])}"


PANELS = {
    "engine_start": Panel(
        0.200,
        0.112,
        "ENGINE START",
        (
            Item("button", -0.074, 0.018, "APU", "Btn_Console_L_01"),
            Item("button", -0.036, 0.018, "ENG START", "Btn_Console_L_02"),
            Item("toggle", 0.006, 0.021, "IGN", "Ignition_L", ("NORM", "OFF"), rest=ON),
            Item("toggle", 0.052, 0.021, "ECU", "EngineControl_L", ("PRI", "SEC"), rest=ON),
            Item("lamp", -0.076, -0.024, "FIRE"),
            Item("lamp", -0.052, -0.024, "GEN"),
            Item("lamp", -0.028, -0.024, "HYD"),
            Item("toggle", 0.006, -0.023, "BOOST", "FuelBoost_L", ("AUTO", "OFF"), rest=ON),
            Item("toggle", 0.052, -0.023, "ANTI-ICE", "AntiIce_L", ("AUTO", "OFF"), rest=ON),
        ),
        (("line", -0.012, 0.034, -0.012, -0.044, 0.0004),),
    ),
    "data_entry": Panel(
        0.094,
        0.112,
        "DATA ENTRY",
        tuple(
            Item("key", (column - 1.5) * 0.0205, 0.024 - row * 0.0195, KEYS[row * 4 + column], _key(row * 4 + column))
            for row in range(4)
            for column in range(4)
        ),
    ),
    "flight": Panel(
        0.102,
        0.112,
        "FLIGHT",
        (
            Item("knob", -0.031, 0.018, "ROLL", "Knob_TrimRoll_L", size=0.8),
            Item("knob", 0.002, 0.018, "YAW", "Knob_TrimYaw_L", size=0.8),
            Item("toggle", -0.036, -0.027, "A/P", "Autopilot_L", ("ON", "DISC"), rest=OFF),
            Item("toggle", 0.001, -0.027, "FCS", "FlightControls_L", ("RESET", "NORM"), rest=OFF),
        ),
        # The angle of attack's limiter goes here
        (("blank", 0.035, 0.018, 0.024, 0.040),),
    ),
    "power": Panel(
        0.062,
        0.316,
        "ELEC",
        (
            # On the ground: fed through the cables, all of its own switched off
            Item("toggle", -0.0235, 0.124, "BATT", "Battery_L", ("ON", "OFF"), rest=OFF),
            Item("toggle", 0.0088, 0.124, "EXT", "ExternalPower_L", ("ON", "OFF"), rest=ON),
            Item("toggle", -0.0235, 0.080, "GEN 1", "Generator_01_L", ("ON", "OFF"), rest=ON),
            Item("toggle", 0.0088, 0.080, "GEN 2", "Generator_02_L", ("ON", "OFF"), rest=ON),
            Item("lamp", 0.000, 0.044, "BUS OFF"),
            Item("toggle", -0.0235, -0.012, "ENG 1", "Engine_01_L", ("ON", "OFF"), rest=OFF),
            Item("toggle", 0.0088, -0.012, "ENG 2", "Engine_02_L", ("ON", "OFF"), rest=OFF),
            # Beside the throttle, where the hand that slows the aircraft already is
            Item("toggle", -0.0080, -0.076, "AIR BRAKE", "AirBrake_L", ("OUT", "IN"), rest=OFF),
        ),
        (
            ("heading", 0.018, "ENGINES"),
            ("line", -0.025, -0.047, 0.025, -0.047, 0.0004),
            ("blank", 0.0, -0.122, 0.046, 0.036),
        ),
    ),
    "lights": Panel(
        0.126,
        0.104,
        "LIGHTS",
        (
            Item("knob", -0.0438, 0.020, "NAV", "Knob_NavigationLight_L", size=0.8, rest=-60),
            Item("knob", -0.003, 0.020, "FORM", "Knob_FormationLight_L", size=0.8, rest=75),
            Item("toggle", 0.031, 0.022, "STROBE", "Strobe_L", ("ON", "OFF"), rest=OFF),
            Item("knob", -0.0438, -0.024, "CONSOLE", "Knob_ConsoleLight_L", size=0.8, rest=40),
            Item("knob", -0.003, -0.024, "FLOOD", "Knob_FloodLight_L", size=0.8, rest=-30),
            Item("button", 0.038, -0.024, "ALL EXT", "Btn_Console_L_03"),
        ),
    ),
    "emergency": Panel(
        0.134,
        0.150,
        "EMERGENCY",
        (
            Item("guard", 0.043, 0.012, "EMER JETT", "Console_L_01"),
            Item("guard", 0.000, 0.012, "FUEL DUMP", "Console_L_02"),
            Item("guard", -0.043, 0.012, "ENG MASTER", "Console_L_03"),
        ),
    ),
    "gear": Panel(
        0.050,
        0.150,
        "GEAR",
        (Item("lamp", 0.0125, -0.040, "TRANSIT"),),
        (("text", 0.014, 0.046, "UP", 0.0060), ("text", 0.0122, 0.010, "DOWN", 0.0056)),
    ),
    # The master arm by itself, then what defends above what looks
    "arming": Panel(
        0.188,
        0.150,
        "",
        (
            Item("guard", -0.064, 0.004, "MASTER ARM", "MasterArm_R"),
            Item("toggle", -0.013, 0.036, "CHAFF", "Chaff_R", ("REL", "OFF"), rest=OFF),
            Item("toggle", 0.027, 0.036, "FLARE", "Flare_R", ("REL", "OFF"), rest=OFF),
            Item("toggle", 0.069, 0.036, "ECM", "Jammer_R", ("XMIT", "STBY"), rest=OFF),
            Item("button", -0.020, -0.034, "RADAR", "Btn_Console_R_03"),
            Item("toggle", 0.025, -0.034, "LASER", "Laser_R", ("ARM", "SAFE"), rest=OFF),
        ),
        (
            ("text", -0.064, 0.0640, "WEAPONS", 0.0060),
            ("text", -0.064, 0.0475, "ARM", 0.0060, AMBER),
            ("text", -0.064, -0.0375, "SAFE", 0.0060),
            ("heading", 0.0640, "DEFENCE", -0.034),
            ("heading", -0.0060, "SENSORS", -0.034),
            ("line", -0.0385, 0.066, -0.0385, -0.066, 0.0004),
            # The radar's own switch, and what counts the flares, go here
            ("blank", 0.066, -0.040, 0.038, 0.044),
        ),
    ),
    "stick_base": Panel(
        0.200,
        0.158,
        "",
        (
            Item("knob", -0.073, 0.036, "COM 1", "Knob_Console_R_01"),
            Item("knob", -0.073, -0.018, "COM 2", "Knob_Console_R_02"),
        ),
        (
            ("text", -0.073, 0.0680, "COMMS", 0.0060),
            ("box", 0.022, 0.0, 0.128, 0.128, 0.012, 0.0005),
            ("text", 0.022, 0.0705, "NOSE DOWN", 0.0052),
            ("text", 0.022, -0.0705, "NOSE UP", 0.0052),
        ),
    ),
    "environment": Panel(
        0.200,
        0.118,
        "CABIN AIR",
        (
            Item("button", -0.074, 0.018, "O2", "Btn_Console_R_01"),
            Item("button", -0.036, 0.018, "ECS", "Btn_Console_R_02"),
            Item("knob", 0.058, 0.014, "CABIN TEMP", "Knob_CabinTemperature_R", size=1.0, rest=20),
            Item("lamp", 0.010, 0.029, "O2 LOW"),
            Item("lamp", 0.010, 0.016, "CABIN"),
            Item("lamp", 0.010, 0.003, "ECS"),
            Item("toggle", -0.069, -0.026, "PRESS", "Pressurization_R", ("NORM", "DUMP"), rest=ON),
            Item("toggle", -0.026, -0.026, "DEFOG", "Defog_R", ("HI", "LO"), rest=OFF),
            Item("toggle", 0.017, -0.026, "SUIT", "SuitVent_R", ("AUTO", "OFF"), rest=ON),
        ),
    ),
    "oxygen": Panel(
        0.200,
        0.112,
        "OXYGEN",
        (
            Item("knob", -0.062, 0.008, "FLOW", "Knob_OxygenFlow_R", size=1.2, rest=-45),
            Item("knob", -0.004, 0.008, "MIXTURE", "Knob_OxygenMixture_R", size=1.2, rest=30),
            Item("toggle", 0.062, 0.021, "SUPPLY", "OxygenSupply_R", ("ON", "OFF"), rest=ON),
            Item("toggle", 0.062, -0.023, "EMERG", "OxygenEmergency_R", ("100%", "NORM"), rest=OFF),
            Item("lamp", -0.062, -0.036, "FLOW"),
            Item("lamp", -0.004, -0.036, "PRESS"),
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
    ),
    # On housings of their own at the pod's ends
    "display_knob": Panel(
        0.050, 0.050, "", (Item("knob", 0.0, -0.005, "BRIGHT", "Knob_Panel_C_01", is_label_above=True),)
    ),
    "volume_knob": Panel(
        0.050, 0.050, "", (Item("knob", 0.0, -0.005, "VOLUME", "Knob_Panel_C_02", is_label_above=True),)
    ),
}
