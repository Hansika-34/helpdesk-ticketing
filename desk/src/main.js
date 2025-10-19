import {
  Badge,
  Button,
  Dialog,
  ErrorMessage,
  FeatherIcon,
  FormControl,
  frappeRequest,
  Input,
  resourcesPlugin,
  setConfig,
  TextInput,
  toast,
  Tooltip,
} from "frappe-ui";

import { createApp } from "vue";
import App from "./App.vue";
import { createDialog } from "./components/dialogs";
import "./index.css";
import { router } from "./router";
import { socket } from "./socket";
import { posthogPlugin } from "./telemetry";
import pinia from './pinia'; // central Pinia instance

const globalComponents = {
  Badge,
  Button,
  Dialog,
  ErrorMessage,
  FeatherIcon,
  FormControl,
  Input,
  Tooltip,
  TextInput,
};

setConfig("resourceFetcher", frappeRequest);
setConfig("fallbackErrorHandler", (error) => {
  const msg = error.exc_type
    ? (error.messages || error.message || []).join(", ")
    : error.message;
  toast.error(msg);
});

const app = createApp(App);

// Register plugins
app.use(resourcesPlugin);
app.use(pinia); // ? Pinia registered
app.use(router);
app.use(posthogPlugin);

// Register global components
for (const c in globalComponents) {
  app.component(c, globalComponents[c]);
}

app.config.globalProperties.$socket = socket;
app.config.globalProperties.$dialog = createDialog;

// Mount app (DEV data handled async)
const mountApp = () => app.mount("#app");

if (import.meta.env.DEV) {
  frappeRequest({
    url: "/api/method/helpdesk.www.helpdesk.index.get_context_for_dev",
  }).then((values) => {
    for (let key in values) {
      window[key] = values[key];
    }
    mountApp();
  });
} else {
  mountApp();
}