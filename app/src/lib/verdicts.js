// How each verdict looks in the app. High-contrast colors that read clearly in a store aisle.
export const VERDICTS = {
  gluten: { label: 'Contains Gluten', short: 'Gluten', color: '#C62828', bg: '#FDECEA', icon: 'close-circle' },
  possible_contamination: { label: 'Possible Gluten Contamination', short: 'Possible', color: '#E65100', bg: '#FFF3E0', icon: 'warning' },
  unknown: { label: 'Unknown', short: 'Unknown', color: '#546E7A', bg: '#ECEFF1', icon: 'help-circle' },
  gluten_free: { label: 'Gluten-Free', short: 'Gluten-Free', color: '#2E7D32', bg: '#E8F5E9', icon: 'checkmark-circle' },
};

export const verdictFor = (status) => VERDICTS[status] ?? VERDICTS.unknown;

// Bakery / restaurant items reported by customers. Deliberately NOT green: nobody has verified them.
export const CUSTOMER_STATUSES = {
  customer_reported: { label: 'Customers report gluten-free · not verified', color: '#1565C0', bg: '#E3F2FD', icon: 'people' },
  disputed: { label: 'Reported gluten-free, but people raised concerns', color: '#E65100', bg: '#FFF3E0', icon: 'warning' },
};
