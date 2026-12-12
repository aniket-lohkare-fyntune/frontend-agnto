export const CHASSIS_NUMBER_ERROR = 'Chassis Number must be exactly 17 characters.';

const CHASSIS_NUMBER_PATTERN = /^[A-HJ-NPR-Z0-9]{17}$/;

export function uppercaseChassisNumber(value: string): string {
  return value.replace(/[a-z]/g, (letter) => letter.toUpperCase());
}

export function chassisNumberProblem(value: string): string | undefined {
  if (/I/i.test(value)) return 'Invalid – contains I';
  if (/O/i.test(value)) return 'Invalid – contains O';
  if (/Q/i.test(value)) return 'Invalid – contains Q';
  if (/[^A-Z0-9]/i.test(value)) return 'Invalid – special characters and spaces are not allowed.';
  if (value.length !== 17 || !CHASSIS_NUMBER_PATTERN.test(value)) return CHASSIS_NUMBER_ERROR;
  return undefined;
}
