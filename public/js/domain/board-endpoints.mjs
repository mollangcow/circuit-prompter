// Endpoint rules for the Arduino UNO (R3 and R4 WiFi), shared by the planner,
// the device groups and the wiring checks. A circuit names a board pin as
// UNO:<pin>, e.g. UNO:D3, UNO:A0, UNO:5V, UNO:GND.
export const POWER_ENDPOINT=/^UNO:(GND\d*|5V|3V3|3\.3V|VIN)$/;
export const SUPPLY_ENDPOINT=/^UNO:(5V|3V3|3\.3V|VIN)$/;
export const GROUND_ENDPOINT=/^UNO:GND\d*$/;
export const SIGNAL_ENDPOINT=/^UNO:[DA]\d+$/;
// The supply for sensors and pull resistors, and the ground, of a board.
// Both UNO boards use 5V logic; the board argument is kept for callers.
export const logicSupply=board=>'UNO:5V';
export const groundEndpoint=board=>'UNO:GND';
