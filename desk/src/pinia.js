import { createPinia, setActivePinia } from "pinia";

// Create a single Pinia instance
const pinia = createPinia();

// Make it globally active for scripts/utilities
setActivePinia(pinia);

export default pinia;