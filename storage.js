const Storage = {
  async get(key, fallback = null) {
    return new Promise((resolve) => {
      chrome.storage.local.get([key], (res) => {
        if (res && res[key] !== undefined) resolve(res[key]);
        else resolve(fallback);
      });
    });
  },
  async set(key, value) {
    return new Promise((resolve) => {
      chrome.storage.local.set({ [key]: value }, () => resolve());
    });
  },
};

export default Storage;
