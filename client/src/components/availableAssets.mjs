export const isAvailableAsset = item => item?.status === 'Active' && Number(item.availableQuantity) >= 1;
