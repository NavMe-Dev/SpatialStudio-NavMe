export const PROJECT_ENVIRONMENTS = [
  { value: 'poc', label: 'POC – Proof of Concept' },
  { value: 'testing', label: 'Dev – Development environment' },
  { value: 'production', label: 'Production – Live project' },
];

// Unclassified existing projects must not silently bypass the live warning.
export function projectEnvironment(value) {
  const clean = String(value ?? '').trim().toLowerCase();
  return PROJECT_ENVIRONMENTS.some((item) => item.value === clean) ? clean : 'production';
}

export function validateProjectEnvironment(value) {
  if (!PROJECT_ENVIRONMENTS.some((item) => item.value === value)) {
    throw new Error('Select a valid project environment.');
  }
  return value;
}

export function projectEnvironmentLabel(value) {
  return PROJECT_ENVIRONMENTS.find((item) => item.value === projectEnvironment(value)).label;
}
