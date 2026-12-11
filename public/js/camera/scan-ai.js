// The two AI calls of a scan, through the server (/api/ai): finding the
// circuit area in a camera frame, and finding the parts on the cut photo.
// Both ask for the least reasoning the model allows (thinking: 'low'): they
// want boxes, not reasoning, and reasoning is most of their wait.

const TIMEOUT_MS = 160000;

const CROP_PROMPT = `
You are a circuit framing AI.
Find the single tight bounding rectangle that contains the useful Arduino circuit workspace in the image.
INCLUDE:
- The breadboard.
- The Arduino board / controller board.
- Components mounted on or directly connected to the breadboard/Arduino.
- Short jumper wire loops that visually belong to the circuit.
EXCLUDE:
- Empty desk/table/background.
- Camera stands, hands, tools, paper, long USB cable runs far away from the Arduino, and unrelated objects.
Return JSON object ONLY. No markdown.
Format: {"box":[ymin,xmin,ymax,xmax],"confidence":0.0}
Coordinates MUST be integers from 0 to 1000, normalized to the image dimensions.
The box should be tight around the circuit workspace; the application will add margin. If no circuit is visible, return {"box":null,"confidence":0}.
  `.trim();

const PARTS_PROMPT = `
You are a breadboard component detection AI.
Analyze the image and locate Arduino-kit input/output devices and main interactive components on the breadboard (e.g., LEDs, tact switches, sensors, potentiometers, ultrasonic sensors, buzzers, motors, LCD/OLED screens, LED matrices, 7-segment displays, relay modules).
CRITICAL EXCLUSIONS: You MUST IGNORE fixed resistors, capacitors, jumper wires, cables, and the Arduino board itself (UNO/Nano/Mega/main controller board). Do NOT generate bounding boxes for these.
Use canonical Arduino-kit names whenever possible:
- LED devices must use the visible color when identifiable: "Red_LED", "Green_LED", "Yellow_LED", "Blue_LED", "White_LED", "Orange_LED", or only "LED" when the color is truly not visible.
- RGB LEDs: a 4-leg LED with a clear, milky or frosted lens (one leg longer), or a small board with one such LED and four pins marked R, G, B and - (RGB LED module), must be named "RGB_LED" with type "LED", never "White_LED". A plain white LED has only 2 legs and no board.
- White LEDs are often clear, transparent, colorless, milky, frosted, or pale/white when unlit. Label those as "White_LED"; do NOT return plain "LED" for a clear or transparent LED body.
- Input switches: "Tact_Switch" for a small square 4-leg tactile pushbutton, otherwise "Button" for a pushbutton/switch.
- Sensors: "Light_Sensor", "Potentiometer_Sensor", "Ultrasonic_Sensor", "Temperature_Sensor", "Humidity_Sensor", "IR_Sensor", "Motion_Sensor", "Sound_Sensor", "Gas_Sensor", "Flame_Sensor", "Soil_Moisture_Sensor", "Touch_Sensor", "Tilt_Sensor", "Hall_Sensor", "Line_Tracking_Sensor", or "Joystick".
- Output devices: "Buzzer", "Motor", "Servo_Motor", "Relay_Module".
- Displays: "LCD_Display", "OLED_Display", "Dot_Matrix_Display", "Seven_Segment_Display".
Potentiometer / variable resistor modules are NOT excluded. Detect them whenever a large metal or plastic rotary body, protruding ribbed shaft, knob, screw trim pot, blue trimpot body, or clearly adjustable variable resistor body is visible.
Shape clues:
- Tact_Switch: small square pushbutton body, usually 4 metal legs, often black/round plunger in the center.
- Ultrasonic_Sensor: HC-SR04 style module with two round metal transducers.
- Buzzer: black or round piezo cylinder, often with a small sound hole or plus marking.
- LCD_Display: rectangular 1602/2004 character screen, backlit panel, many header pins, or I2C backpack.
- OLED_Display: small dark rectangular screen module, often SSD1306/I2C.
- Dot_Matrix_Display: 8x8 LED grid or MAX7219 matrix module.
- Seven_Segment_Display: numeric digit display with segment bars.
- Joystick: two-axis thumb stick module with a small stick/cap and pins such as VRx/VRy/SW.
- Relay_Module: blue/black relay block module with screw terminal or COM/NO/NC markings.
IMPORTANT:
1. For LEDs, include the visible color in underscore format whenever possible: "Red_LED", "Blue_LED", "Green_LED", "Yellow_LED", or "White_LED". Do NOT return plain "LED" when the LED body/light color is visible. If the LED lens/body is clear, transparent, colorless, frosted, milky, or pale white, treat it as "White_LED".
2. For sensors and modules, use the specific canonical name above when possible, e.g., "Light_Sensor", "Potentiometer_Sensor", "Ultrasonic_Sensor", "Buzzer", "LCD_Display".
3. Photoresistors, LDRs, CdS cells, and light sensor modules MUST be named "Light_Sensor" ONLY when a small flat light-sensitive disk/cell or exposed serpentine CdS face is visible. The bounding box should tightly enclose that disk/cell/module, not empty breadboard holes, wires, or nearby resistors.
4. Potentiometers / variable resistors MUST be named "Potentiometer_Sensor" when a cylindrical metal can, rotary knob/shaft, ribbed shaft, screw slot, or three-terminal adjustable resistor body is visible. Do NOT label a large metal knob or shaft as "Light_Sensor".
5. Do NOT estimate knob position, output percentage, or current resistance from the image. If a nominal resistance marking is clearly printed and readable, you may add optional "nominalOhm" (e.g., 10000), but it is not a measured output value.
6. If uncertain between Light_Sensor and Potentiometer_Sensor, choose "Potentiometer_Sensor" when there is any knob/shaft/screw/rotary hardware; choose "Light_Sensor" only when the light-sensitive CdS/LDR face is clearly visible.
Return a JSON array ONLY. Do not include markdown formatting like \`\`\`json.
Format: [{"name": "Component Name", "type": "LED|Button|Sensor|Motor|Servo|Buzzer|Display|Other", "box": [ymin, xmin, ymax, xmax]}]
Coordinates MUST be integers scaled between 0 and 1000, representing [top, left, bottom, right] normalized to the image dimensions. Make boxes tight around the visible component body.
Example: [{"name": "Red_LED", "type": "LED", "box": [450, 600, 540, 660]}, {"name": "Tact_Switch", "type": "Button", "box": [300, 120, 370, 190]}, {"name": "LCD_Display", "type": "Display", "box": [80, 300, 260, 850]}, {"name": "Potentiometer_Sensor", "type": "Sensor", "nominalOhm": 10000, "box": [410, 220, 760, 470]}]
If no valid components are found, return [].
  `.trim();

// POST /api/ai with one JPEG frame; resolves with the parsed JSON answer.
async function askAi({apiKey, model}, prompt, base64) {
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch('/api/ai', {
      method: 'POST', headers: {'Content-Type': 'application/json'}, signal: controller.signal,
      body: JSON.stringify({apiKey, model, prompt, frames: [base64], thinking: 'low'}),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok === false) throw Object.assign(new Error(data.error || `요청에 실패했습니다(${response.status})`), {retry: data.retry});
    return data.result;
  } finally {
    clearTimeout(timer);
  }
}

// The circuit's box {box:[ymin,xmin,ymax,xmax] 0-1000, confidence}, or null (no circuit, or any failure).
export async function findCircuit(settings, base64) {
  try {
    const parsed = await askAi(settings, CROP_PROMPT, base64);
    const box = Array.isArray(parsed?.box) ? parsed.box.map(Number) : null;
    if (!box || box.length !== 4 || box.some(v => !Number.isFinite(v))) return null;
    return {box: box.map(v => Math.max(0, Math.min(1000, Math.round(v)))), confidence: Number.isFinite(Number(parsed.confidence)) ? Number(parsed.confidence) : 0};
  } catch (error) {
    console.warn('Gemini Circuit Crop Error:', error);
    return null;
  }
}

// The parts found on the photo: [{name, type, box, ...}] as the model returned them.
export async function findParts(settings, base64) {
  const parsed = await askAi(settings, PARTS_PROMPT, base64);
  if (Array.isArray(parsed)) return parsed;
  const inner = parsed && typeof parsed === 'object' ? Object.values(parsed).find(Array.isArray) : null;
  if (inner) return inner;
  throw new Error(`AI가 인식한 결과가 올바른 배열 형태가 아닙니다.\n\nAI 원문:\n${JSON.stringify(parsed)}`);
}
