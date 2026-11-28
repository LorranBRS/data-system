export interface ReportTheme {
  id: string;
  name: string;
  palette: string[];
  canvas: string;
  visual: string;
  text: string;
}

export const THEMES: ReportTheme[] = [
  { id: 'padrao', name: 'Padrão', palette: ['#118DFF', '#12239E', '#E66C37', '#6B007B', '#E044A7', '#744EC2', '#D9B300', '#D64550', '#197278', '#1AAB40'], canvas: '#eaeaea', visual: '#ffffff', text: '#252423' },
  { id: 'oceano', name: 'Oceano', palette: ['#0B7285', '#1098AD', '#3BC9DB', '#1864AB', '#4DABF7', '#5C7CFA', '#20C997', '#087F5B', '#74C0FC', '#364FC7'], canvas: '#e7f0f3', visual: '#ffffff', text: '#0b2530' },
  { id: 'por-do-sol', name: 'Pôr do sol', palette: ['#F76707', '#E8590C', '#F59F00', '#D9480F', '#C2255C', '#FF922B', '#FCC419', '#A61E4D', '#F783AC', '#862E9C'], canvas: '#f6eee8', visual: '#ffffff', text: '#2b1a10' },
  { id: 'floresta', name: 'Floresta', palette: ['#2B8A3E', '#5C940D', '#37B24D', '#94D82D', '#087F5B', '#66A80F', '#A9E34B', '#0CA678', '#1B4332', '#D8F5A2'], canvas: '#eaf1e8', visual: '#ffffff', text: '#18291a' },
  { id: 'executivo', name: 'Executivo', palette: ['#1F2937', '#B45309', '#4B5563', '#D97706', '#6B7280', '#92400E', '#9CA3AF', '#F59E0B', '#374151', '#FCD34D'], canvas: '#ececec', visual: '#ffffff', text: '#111827' },
  { id: 'noturno', name: 'Noturno', palette: ['#4CC9F0', '#F72585', '#B5179E', '#7209B7', '#4361EE', '#3A0CA3', '#4895EF', '#FFD166', '#06D6A0', '#EF476F'], canvas: '#11131a', visual: '#1c1f2b', text: '#e6e8ef' },
  { id: 'daltonico', name: 'Acessível', palette: ['#0072B2', '#E69F00', '#009E73', '#CC79A7', '#56B4E9', '#D55E00', '#F0E442', '#000000', '#999999', '#882255'], canvas: '#eeeeee', visual: '#ffffff', text: '#222222' },
];

export const themeById = (id: string) => THEMES.find((t) => t.id === id) ?? THEMES[0];
