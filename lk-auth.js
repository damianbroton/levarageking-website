/* LevarageKing auth storage: persistent when Remember me is checked, tab-only otherwise. */
window.lkAuthStorage = {
  getItem: async (key) => {
    const remember = localStorage.getItem("lkRememberClient") !== "false";
    const primary = remember ? localStorage : sessionStorage;
    const secondary = remember ? sessionStorage : localStorage;
    return primary.getItem(key) ?? secondary.getItem(key);
  },
  setItem: async (key, value) => {
    const remember = localStorage.getItem("lkRememberClient") !== "false";
    const primary = remember ? localStorage : sessionStorage;
    const secondary = remember ? sessionStorage : localStorage;
    primary.setItem(key, value);
    secondary.removeItem(key);
  },
  removeItem: async (key) => {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  }
};