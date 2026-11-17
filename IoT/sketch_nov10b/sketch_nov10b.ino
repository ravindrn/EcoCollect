
/*
  EcoCollect Smart Bin
  Version 2 - Stable Fill-Level Monitoring
  ESP32 + HC-SR04
*/

#define TRIG_PIN 18
#define ECHO_PIN 19

const float EMPTY_DISTANCE = 40.0;
const float FULL_DISTANCE = 5.0;

const int SAMPLE_COUNT = 7;

// Read one distance measurement
float readDistance() {

  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(2);

  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);

  digitalWrite(TRIG_PIN, LOW);

  long duration = pulseIn(ECHO_PIN, HIGH, 30000);

  if (duration == 0) {
    return -1;
  }

  float distance = duration * 0.0343 / 2.0;

  if (distance < 2 || distance > 400) {
    return -1;
  }

  return distance;
}

// Calculate median from valid measurements
float getStableDistance() {

  float readings[SAMPLE_COUNT];
  int count = 0;

  for (int i = 0; i < SAMPLE_COUNT; i++) {

    float distance = readDistance();

    if (distance > 0) {
      readings[count] = distance;
      count++;
    }

    delay(60);
  }

  if (count == 0) {
    return -1;
  }

  // Sort readings from smallest to largest
  for (int i = 0; i < count - 1; i++) {
    for (int j = i + 1; j < count; j++) {

      if (readings[i] > readings[j]) {

        float temp = readings[i];
        readings[i] = readings[j];
        readings[j] = temp;

      }
    }
  }

  // Return middle value
  if (count % 2 == 1) {
    return readings[count / 2];
  }

  return (readings[count / 2 - 1] +
          readings[count / 2]) / 2.0;
}

void setup() {

  Serial.begin(115200);

  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);

  digitalWrite(TRIG_PIN, LOW);

  Serial.println();
  Serial.println("EcoCollect Smart Bin V2");
  Serial.println("Stable Sensor Monitoring");
}

void loop() {

  float distance = getStableDistance();

  if (distance < 0) {

    Serial.println("ERROR: No valid sensor reading!");

  } else {

    float fillLevel =
      ((EMPTY_DISTANCE - distance) /
      (EMPTY_DISTANCE - FULL_DISTANCE)) * 100.0;

    fillLevel = constrain(fillLevel, 0, 100);

    Serial.println("--------------------------");

    Serial.print("Stable Distance: ");
    Serial.print(distance, 2);
    Serial.println(" cm");

    Serial.print("Fill Level: ");
    Serial.print(fillLevel, 1);
    Serial.println("%");

    if (fillLevel < 50) {
      Serial.println("Status: AVAILABLE");
    }
    else if (fillLevel < 80) {
      Serial.println("Status: FILLING");
    }
    else {
      Serial.println("Status: ALMOST FULL");
    }
  }

  delay(1000);
}
