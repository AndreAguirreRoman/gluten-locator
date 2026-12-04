// How each verdict looks in the app. High-contrast colors that read clearly in a store aisle.
export const VERDICTS = {
  gluten: { label: 'Contains Gluten', color: '#C62828', bg: '#FDECEA', icon: 'close-circle' },
  possible_contamination: { label: 'Possible Gluten Contamination', color: '#E65100', bg: '#FFF3E0', icon: 'warning' },
  unknown: { label: 'Unknown', color: '#546E7A', bg: '#ECEFF1', icon: 'help-circle' },
  gluten_free: { label: 'Gluten-Free', color: '#2E7D32', bg: '#E8F5E9', icon: 'checkmark-circle' },
};

export const verdictFor = (status) => VERDICTS[status] ?? VERDICTS.unknown;
