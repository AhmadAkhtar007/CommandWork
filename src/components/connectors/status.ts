/** What the page frame gives each tab: one busy line, one notice, one error, shared across both. */
export type PageStatus = {
  busy: string;
  setBusy: (label: string) => void;
  setError: (message: string) => void;
  setNotice: (message: string) => void;
};
