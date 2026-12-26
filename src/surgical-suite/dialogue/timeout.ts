// The WHO Surgical Safety Checklist "Time out" (before skin incision; WHO 2009), adapted for this training simulation:
// each item is said by one member of the team and confirmed by the learner. Items that do not apply to a simulated
// patient say so (antibiotics, imaging) rather than inventing clinical details.
export const TIMEOUT_ITEMS: { line: string; item: string }[] = [
  { line: 'timeout.0', item: 'The team has introduced itself by name and role' },
  { line: 'timeout.1', item: 'Patient, procedure and incision site confirmed' },
  { line: 'timeout.2', item: 'Antibiotic prophylaxis; anaesthetic concerns' },
  { line: 'timeout.3', item: 'Sterility and equipment confirmed' },
  { line: 'timeout.4', item: 'Critical steps and essential imaging' },
];
