import { squareRepeatedly } from "./vault.js";

onmessage = ({ data: { value, count, N } }) => postMessage(squareRepeatedly(value, count, N));
