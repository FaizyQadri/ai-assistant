import { useColorScheme } from 'react-native';

const light = { ink: '#1b1d22', soft: '#565c66', page: '#ffffff', panel: '#f2f4f5', line: '#dbdfe3', field: '#8a919b', marker: '#ffd83d', onMarker: '#1b1d22', markerSoft: '#fff3b8', error: '#a3211b', errorSoft: '#fdeceb' };
const dark = { ink: '#eceef0', soft: '#a5abb5', page: '#17191d', panel: '#1f2227', line: '#33373e', field: '#6d7480', marker: '#ffd83d', onMarker: '#1b1d22', markerSoft: '#4a4015', error: '#ff9d94', errorSoft: '#3b1f1e' };

export const useTheme = () => (useColorScheme() === 'dark' ? dark : light);
