// Keep the calls explicit so the H5 compiler retains both storage APIs.
export const storage = {
  getStorageSync(key) {
    return uni.getStorageSync(key)
  },
  setStorageSync(key, value) {
    uni.setStorageSync(key, value)
  },
}
