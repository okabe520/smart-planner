import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import uni from '@dcloudio/uni-h5-vite'

export default defineConfig({
  plugins: [vue(), uni()],
  resolve: {
    extensions: ['.vue', '.js', '.json']
  },
  define: {
    'process.env.NODE_ENV': '"development"',
    'process.env.UNI_PLATFORM': '"h5"'
  }
})
