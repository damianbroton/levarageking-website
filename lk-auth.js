/* LevarageKing auth storage: remember across visits only when the client opts in. */
window.lkAuthStorage = {
  getItem: async (key) => {
    const remember = localStorage.getItem("lkRememberClient") !== "false";
    if (!remember) {
      // Do not resurrect an older persistent session when Remember me is off.
      localStorage.removeItem(key);
      return sessionStorage.getItem(key);
    }
    const persistent = localStorage.getItem(key);
    if (persistent !== null) return persistent;
    // Promote an existing tab session if the client switches Remember me on.
    const temporary = sessionStorage.getItem(key);
    if (temporary !== null) {
      localStorage.setItem(key, temporary);
      sessionStorage.removeItem(key);
    }
    return temporary;
  },
  setItem: async (key, value) => {
    const remember = localStorage.getItem("lkRememberClient") !== "false";
    if (remember) {
      localStorage.setItem(key, value);
      sessionStorage.removeItem(key);
    } else {
      sessionStorage.setItem(key, value);
      localStorage.removeItem(key);
    }
  },
  removeItem: async (key) => {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  }
};