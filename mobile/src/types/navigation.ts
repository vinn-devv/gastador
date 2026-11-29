export type RootStackParamList = {
  "(tabs)": undefined;
  "new-expense": { amount?: string; merchant?: string; date?: string; externalReference?: string } | undefined;
  scan: undefined;
  expenses: undefined;
  "receipt-details": { id: string };
  "new-cycle": undefined;
};

export type TabParamList = {
  index: undefined;
  activity: undefined;
  insights: undefined;
  settings: undefined;
};

