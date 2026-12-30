import type { Continent, CountryMeta, MicrostateLoupeGroup } from '../types/atlas';

/**
 * Compact source tuple format:
 * [id, iso2, name, capital, [lon, lat], continent, areaKm2, flags, utcOffsets]
 * flags bitmask / string:
 *   U = isUN193
 *   M = isMicrostate (toggled by "Include microstates")
 *   I = isIsland
 *   L = isLandlocked
 */
type RawCountryRow = [
  id: string,
  iso2: string,
  name: string,
  capital: string,
  capitalCoords: [number, number],
  continent: Continent,
  areaKm2: number,
  flags: string,
  utcOffsets: number[],
];

const RAW_COUNTRIES: RawCountryRow[] = [
  // --- A ---
  ['004', 'AF', 'Afghanistan', 'Kabul', [69.17, 34.53], 'Asia', 652230, 'UL', [4.5]],
  ['248', 'AX', 'Åland', 'Mariehamn', [19.93, 60.1], 'Europe', 1580, 'I', [2]],
  ['008', 'AL', 'Albania', 'Tirana', [19.82, 41.33], 'Europe', 28748, 'U', [1]],
  ['012', 'DZ', 'Algeria', 'Algiers', [3.06, 36.75], 'Africa', 2381741, 'U', [1]],
  ['016', 'AS', 'American Samoa', 'Pago Pago', [-170.7, -14.28], 'Oceania', 199, 'I', [-11]],
  ['020', 'AD', 'Andorra', 'Andorra la Vella', [1.52, 42.51], 'Europe', 468, 'UML', [1]],
  ['024', 'AO', 'Angola', 'Luanda', [13.23, -8.84], 'Africa', 1246700, 'U', [1]],
  ['660', 'AI', 'Anguilla', 'The Valley', [-63.05, 18.22], 'North America', 91, 'I', [-4]],
  ['010', 'AQ', 'Antarctica', '—', [0, -82], 'Antarctica', 14000000, '', [0]],
  ['028', 'AG', 'Antigua and Barbuda', "St. John's", [-61.85, 17.12], 'North America', 442, 'UMI', [-4]],
  ['032', 'AR', 'Argentina', 'Buenos Aires', [-58.38, -34.6], 'South America', 2780400, 'U', [-3]],
  ['051', 'AM', 'Armenia', 'Yerevan', [44.51, 40.18], 'Asia', 29743, 'UL', [4]],
  ['533', 'AW', 'Aruba', 'Oranjestad', [-70.03, 12.52], 'North America', 180, 'I', [-4]],
  ['ATC', 'AU', 'Ashmore and Cartier Is.', '—', [123.0, -12.25], 'Oceania', 5, 'I', [8]],
  ['036', 'AU', 'Australia', 'Canberra', [149.13, -35.28], 'Oceania', 7692024, 'UI', [8, 9.5, 10]],
  ['040', 'AT', 'Austria', 'Vienna', [16.37, 48.21], 'Europe', 83871, 'UL', [1]],
  ['031', 'AZ', 'Azerbaijan', 'Baku', [49.87, 40.41], 'Asia', 86600, 'UL', [4]],

  // --- B ---
  ['044', 'BS', 'Bahamas', 'Nassau', [-77.35, 25.05], 'North America', 13943, 'UI', [-5]],
  ['048', 'BH', 'Bahrain', 'Manama', [50.59, 26.22], 'Asia', 786, 'UMI', [3]],
  ['050', 'BD', 'Bangladesh', 'Dhaka', [90.41, 23.81], 'Asia', 148460, 'U', [6]],
  ['052', 'BB', 'Barbados', 'Bridgetown', [-59.61, 13.1], 'North America', 430, 'UMI', [-4]],
  ['112', 'BY', 'Belarus', 'Minsk', [27.57, 53.9], 'Europe', 207600, 'UL', [3]],
  ['056', 'BE', 'Belgium', 'Brussels', [4.35, 50.85], 'Europe', 30528, 'U', [1]],
  ['084', 'BZ', 'Belize', 'Belmopan', [-88.77, 17.25], 'North America', 22966, 'U', [-6]],
  ['204', 'BJ', 'Benin', 'Porto-Novo', [2.63, 6.5], 'Africa', 112622, 'U', [1]],
  ['060', 'BM', 'Bermuda', 'Hamilton', [-64.78, 32.3], 'North America', 54, 'I', [-4]],
  ['064', 'BT', 'Bhutan', 'Thimphu', [89.64, 27.47], 'Asia', 38394, 'UL', [6]],
  ['068', 'BO', 'Bolivia', 'La Paz', [-68.15, -16.5], 'South America', 1098581, 'UL', [-4]],
  ['070', 'BA', 'Bosnia and Herzegovina', 'Sarajevo', [18.41, 43.86], 'Europe', 51209, 'U', [1]],
  ['072', 'BW', 'Botswana', 'Gaborone', [25.91, -24.65], 'Africa', 581730, 'UL', [2]],
  ['076', 'BR', 'Brazil', 'Brasília', [-47.88, -15.79], 'South America', 8515767, 'U', [-5, -4, -3, -2]],
  ['086', 'IO', 'Br. Indian Ocean Ter.', 'Diego Garcia', [72.42, -7.31], 'Asia', 60, 'I', [6]],
  ['092', 'VG', 'British Virgin Is.', 'Road Town', [-64.62, 18.43], 'North America', 151, 'I', [-4]],
  ['096', 'BN', 'Brunei', 'Bandar Seri Begawan', [114.95, 4.9], 'Asia', 5765, 'UI', [8]],
  ['100', 'BG', 'Bulgaria', 'Sofia', [23.32, 42.7], 'Europe', 110879, 'U', [2]],
  ['854', 'BF', 'Burkina Faso', 'Ouagadougou', [-1.52, 12.37], 'Africa', 274222, 'UL', [0]],
  ['108', 'BI', 'Burundi', 'Gitega', [29.93, -3.43], 'Africa', 27834, 'UL', [2]],

  // --- C ---
  ['132', 'CV', 'Cabo Verde', 'Praia', [-23.51, 14.93], 'Africa', 4033, 'UI', [-1]],
  ['116', 'KH', 'Cambodia', 'Phnom Penh', [104.92, 11.56], 'Asia', 181035, 'U', [7]],
  ['120', 'CM', 'Cameroon', 'Yaoundé', [11.52, 3.85], 'Africa', 475442, 'U', [1]],
  ['124', 'CA', 'Canada', 'Ottawa', [-75.7, 45.42], 'North America', 9984670, 'U', [-8, -7, -6, -5, -4, -3.5]],
  ['136', 'KY', 'Cayman Is.', 'George Town', [-81.38, 19.3], 'North America', 264, 'I', [-5]],
  ['140', 'CF', 'Central African Rep.', 'Bangui', [18.56, 4.39], 'Africa', 622984, 'UL', [1]],
  ['148', 'TD', 'Chad', "N'Djamena", [15.05, 12.13], 'Africa', 1284000, 'UL', [1]],
  ['152', 'CL', 'Chile', 'Santiago', [-70.67, -33.45], 'South America', 756102, 'U', [-6, -4]],
  ['156', 'CN', 'China', 'Beijing', [116.41, 39.9], 'Asia', 9596961, 'U', [8]],
  ['170', 'CO', 'Colombia', 'Bogotá', [-74.07, 4.71], 'South America', 1141748, 'U', [-5]],
  ['174', 'KM', 'Comoros', 'Moroni', [43.26, -11.7], 'Africa', 1862, 'UMI', [3]],
  ['178', 'CG', 'Congo', 'Brazzaville', [15.28, -4.27], 'Africa', 342000, 'U', [1]],
  ['184', 'CK', 'Cook Is.', 'Avarua', [-159.78, -21.21], 'Oceania', 236, 'I', [-10]],
  ['188', 'CR', 'Costa Rica', 'San José', [-84.09, 9.93], 'North America', 51100, 'U', [-6]],
  ['384', 'CI', "Côte d'Ivoire", 'Yamoussoukro', [-5.28, 6.83], 'Africa', 322463, 'U', [0]],
  ['191', 'HR', 'Croatia', 'Zagreb', [15.98, 45.81], 'Europe', 56594, 'U', [1]],
  ['192', 'CU', 'Cuba', 'Havana', [-82.37, 23.11], 'North America', 109884, 'UI', [-5]],
  ['531', 'CW', 'Curaçao', 'Willemstad', [-68.93, 12.12], 'North America', 444, 'I', [-4]],
  ['196', 'CY', 'Cyprus', 'Nicosia', [33.38, 35.19], 'Europe', 9251, 'UI', [2]],
  ['203', 'CZ', 'Czechia', 'Prague', [14.44, 50.08], 'Europe', 78865, 'UL', [1]],

  // --- D ---
  ['180', 'CD', 'Dem. Rep. Congo', 'Kinshasa', [15.27, -4.44], 'Africa', 2344858, 'U', [1, 2]],
  ['208', 'DK', 'Denmark', 'Copenhagen', [12.57, 55.68], 'Europe', 42933, 'U', [1]],
  ['262', 'DJ', 'Djibouti', 'Djibouti', [43.15, 11.59], 'Africa', 23200, 'U', [3]],
  ['212', 'DM', 'Dominica', 'Roseau', [-61.37, 15.3], 'North America', 751, 'UMI', [-4]],
  ['214', 'DO', 'Dominican Rep.', 'Santo Domingo', [-69.93, 18.49], 'North America', 48671, 'UI', [-4]],

  // --- E ---
  ['218', 'EC', 'Ecuador', 'Quito', [-78.47, -0.18], 'South America', 276841, 'U', [-6, -5]],
  ['818', 'EG', 'Egypt', 'Cairo', [31.24, 30.04], 'Africa', 1002450, 'U', [2]],
  ['222', 'SV', 'El Salvador', 'San Salvador', [-89.22, 13.69], 'North America', 21041, 'U', [-6]],
  ['226', 'GQ', 'Eq. Guinea', 'Malabo', [8.78, 3.75], 'Africa', 28051, 'U', [1]],
  ['232', 'ER', 'Eritrea', 'Asmara', [38.93, 15.33], 'Africa', 117600, 'U', [3]],
  ['233', 'EE', 'Estonia', 'Tallinn', [24.75, 59.44], 'Europe', 45227, 'U', [2]],
  ['748', 'SZ', 'Eswatini', 'Mbabane', [31.13, -26.31], 'Africa', 17364, 'UL', [2]],
  ['231', 'ET', 'Ethiopia', 'Addis Ababa', [38.76, 9.03], 'Africa', 1104300, 'UL', [3]],

  // --- F ---
  ['234', 'FO', 'Faeroe Is.', 'Tórshavn', [-6.77, 62.01], 'Europe', 1393, 'I', [0]],
  ['238', 'FK', 'Falkland Is.', 'Stanley', [-57.85, -51.69], 'South America', 12173, 'I', [-3]],
  ['242', 'FJ', 'Fiji', 'Suva', [178.44, -18.14], 'Oceania', 18274, 'UI', [12]],
  ['246', 'FI', 'Finland', 'Helsinki', [24.94, 60.17], 'Europe', 338424, 'U', [2]],
  ['250', 'FR', 'France', 'Paris', [2.35, 48.86], 'Europe', 551695, 'U', [1]],
  ['258', 'PF', 'Fr. Polynesia', 'Papeete', [-149.57, -17.53], 'Oceania', 4167, 'I', [-10]],
  ['260', 'TF', 'Fr. S. Antarctic Lands', 'Port-aux-Français', [70.22, -49.35], 'Antarctica', 7747, 'I', [5]],

  // --- G ---
  ['266', 'GA', 'Gabon', 'Libreville', [9.45, 0.39], 'Africa', 267668, 'U', [1]],
  ['270', 'GM', 'Gambia', 'Banjul', [-16.58, 13.45], 'Africa', 11295, 'U', [0]],
  ['268', 'GE', 'Georgia', 'Tbilisi', [44.83, 41.72], 'Asia', 69700, 'U', [4]],
  ['276', 'DE', 'Germany', 'Berlin', [13.4, 52.52], 'Europe', 357022, 'U', [1]],
  ['288', 'GH', 'Ghana', 'Accra', [-0.19, 5.6], 'Africa', 238533, 'U', [0]],
  ['300', 'GR', 'Greece', 'Athens', [23.73, 37.98], 'Europe', 131957, 'U', [2]],
  ['304', 'GL', 'Greenland', 'Nuuk', [-51.72, 64.18], 'North America', 2166086, 'I', [-3]],
  ['308', 'GD', 'Grenada', "St. George's", [-61.75, 12.06], 'North America', 344, 'UMI', [-4]],
  ['316', 'GU', 'Guam', 'Hagåtña', [144.75, 13.47], 'Oceania', 549, 'I', [10]],
  ['320', 'GT', 'Guatemala', 'Guatemala City', [-90.51, 14.63], 'North America', 108889, 'U', [-6]],
  ['831', 'GG', 'Guernsey', 'St. Peter Port', [-2.54, 49.45], 'Europe', 65, 'I', [0]],
  ['324', 'GN', 'Guinea', 'Conakry', [-13.58, 9.64], 'Africa', 245857, 'U', [0]],
  ['624', 'GW', 'Guinea-Bissau', 'Bissau', [-15.6, 11.86], 'Africa', 36125, 'U', [0]],
  ['328', 'GY', 'Guyana', 'Georgetown', [-58.16, 6.8], 'South America', 214969, 'U', [-4]],

  // --- H ---
  ['332', 'HT', 'Haiti', 'Port-au-Prince', [-72.31, 18.59], 'North America', 27750, 'UI', [-5]],
  ['334', 'HM', 'Heard I. and McDonald Is.', '—', [73.5, -53.1], 'Antarctica', 372, 'I', [5]],
  ['340', 'HN', 'Honduras', 'Tegucigalpa', [-87.21, 14.07], 'North America', 112492, 'U', [-6]],
  ['344', 'HK', 'Hong Kong', 'Hong Kong', [114.17, 22.32], 'Asia', 1106, '', [8]],
  ['348', 'HU', 'Hungary', 'Budapest', [19.04, 47.5], 'Europe', 93028, 'UL', [1]],

  // --- I ---
  ['352', 'IS', 'Iceland', 'Reykjavík', [-21.94, 64.15], 'Europe', 103000, 'UI', [0]],
  ['356', 'IN', 'India', 'New Delhi', [77.21, 28.61], 'Asia', 3287263, 'U', [5.5]],
  ['IOT', 'CX', 'Indian Ocean Ter.', 'Flying Fish Cove', [105.68, -10.42], 'Asia', 135, 'I', [7]],
  ['360', 'ID', 'Indonesia', 'Jakarta', [106.85, -6.21], 'Asia', 1904569, 'UI', [7, 8, 9]],
  ['364', 'IR', 'Iran', 'Tehran', [51.39, 35.69], 'Asia', 1648195, 'U', [3.5]],
  ['368', 'IQ', 'Iraq', 'Baghdad', [44.36, 33.31], 'Asia', 438317, 'U', [3]],
  ['372', 'IE', 'Ireland', 'Dublin', [-6.26, 53.35], 'Europe', 70273, 'UI', [0]],
  ['833', 'IM', 'Isle of Man', 'Douglas', [-4.48, 54.15], 'Europe', 572, 'I', [0]],
  ['376', 'IL', 'Israel', 'Jerusalem', [35.21, 31.77], 'Asia', 20770, 'U', [2]],
  ['380', 'IT', 'Italy', 'Rome', [12.5, 41.9], 'Europe', 301340, 'U', [1]],

  // --- J ---
  ['388', 'JM', 'Jamaica', 'Kingston', [-76.79, 18.0], 'North America', 10991, 'UI', [-5]],
  ['392', 'JP', 'Japan', 'Tokyo', [139.69, 35.69], 'Asia', 377975, 'UI', [9]],
  ['832', 'JE', 'Jersey', 'Saint Helier', [-2.1, 49.19], 'Europe', 118, 'I', [0]],
  ['400', 'JO', 'Jordan', 'Amman', [35.93, 31.95], 'Asia', 89342, 'U', [3]],

  // --- K ---
  ['398', 'KZ', 'Kazakhstan', 'Astana', [71.45, 51.17], 'Asia', 2724900, 'UL', [5]],
  ['404', 'KE', 'Kenya', 'Nairobi', [36.82, -1.29], 'Africa', 580367, 'U', [3]],
  ['296', 'KI', 'Kiribati', 'Tarawa', [173.0, 1.33], 'Oceania', 811, 'UMI', [12, 13, 14]],
  ['XKX', 'XK', 'Kosovo', 'Pristina', [21.17, 42.66], 'Europe', 10887, 'L', [1]],
  ['414', 'KW', 'Kuwait', 'Kuwait City', [47.98, 29.38], 'Asia', 17818, 'U', [3]],
  ['417', 'KG', 'Kyrgyzstan', 'Bishkek', [74.59, 42.87], 'Asia', 199951, 'UL', [6]],

  // --- L ---
  ['418', 'LA', 'Laos', 'Vientiane', [102.63, 17.97], 'Asia', 236800, 'UL', [7]],
  ['428', 'LV', 'Latvia', 'Riga', [24.11, 56.95], 'Europe', 64589, 'U', [2]],
  ['422', 'LB', 'Lebanon', 'Beirut', [35.5, 33.89], 'Asia', 10452, 'U', [2]],
  ['426', 'LS', 'Lesotho', 'Maseru', [27.48, -29.31], 'Africa', 30355, 'UL', [2]],
  ['430', 'LR', 'Liberia', 'Monrovia', [-10.8, 6.3], 'Africa', 111369, 'U', [0]],
  ['434', 'LY', 'Libya', 'Tripoli', [13.19, 32.89], 'Africa', 1759540, 'U', [2]],
  ['438', 'LI', 'Liechtenstein', 'Vaduz', [9.52, 47.14], 'Europe', 160, 'UML', [1]],
  ['440', 'LT', 'Lithuania', 'Vilnius', [25.28, 54.69], 'Europe', 65300, 'U', [2]],
  ['442', 'LU', 'Luxembourg', 'Luxembourg', [6.13, 49.61], 'Europe', 2586, 'UML', [1]],

  // --- M ---
  ['446', 'MO', 'Macao', 'Macao', [113.54, 22.2], 'Asia', 33, '', [8]],
  ['450', 'MG', 'Madagascar', 'Antananarivo', [47.52, -18.88], 'Africa', 587041, 'UI', [3]],
  ['454', 'MW', 'Malawi', 'Lilongwe', [33.79, -13.96], 'Africa', 118484, 'UL', [2]],
  ['458', 'MY', 'Malaysia', 'Kuala Lumpur', [101.69, 3.14], 'Asia', 330803, 'U', [8]],
  ['462', 'MV', 'Maldives', 'Malé', [73.51, 4.18], 'Asia', 298, 'UMI', [5]],
  ['466', 'ML', 'Mali', 'Bamako', [-8.0, 12.64], 'Africa', 1240192, 'UL', [0]],
  ['470', 'MT', 'Malta', 'Valletta', [14.51, 35.9], 'Europe', 316, 'UMI', [1]],
  ['584', 'MH', 'Marshall Islands', 'Majuro', [171.38, 7.09], 'Oceania', 181, 'UMI', [12]],
  ['478', 'MR', 'Mauritania', 'Nouakchott', [-15.96, 18.08], 'Africa', 1030700, 'U', [0]],
  ['480', 'MU', 'Mauritius', 'Port Louis', [57.5, -20.16], 'Africa', 2040, 'UMI', [4]],
  ['484', 'MX', 'Mexico', 'Mexico City', [-99.13, 19.43], 'North America', 1964375, 'U', [-8, -7, -6, -5]],
  ['583', 'FM', 'Micronesia', 'Palikir', [158.16, 6.92], 'Oceania', 702, 'UMI', [10, 11]],
  ['498', 'MD', 'Moldova', 'Chișinău', [28.86, 47.01], 'Europe', 33846, 'UL', [2]],
  ['492', 'MC', 'Monaco', 'Monaco', [7.42, 43.73], 'Europe', 2, 'UM', [1]],
  ['496', 'MN', 'Mongolia', 'Ulaanbaatar', [106.92, 47.92], 'Asia', 1564116, 'UL', [7, 8]],
  ['499', 'ME', 'Montenegro', 'Podgorica', [19.26, 42.44], 'Europe', 13812, 'U', [1]],
  ['500', 'MS', 'Montserrat', 'Plymouth', [-62.19, 16.74], 'North America', 102, 'I', [-4]],
  ['504', 'MA', 'Morocco', 'Rabat', [-6.85, 34.02], 'Africa', 446550, 'U', [1]],
  ['508', 'MZ', 'Mozambique', 'Maputo', [32.58, -25.97], 'Africa', 801590, 'U', [2]],
  ['104', 'MM', 'Myanmar', 'Naypyidaw', [96.13, 19.76], 'Asia', 676578, 'U', [6.5]],

  // --- N ---
  ['516', 'NA', 'Namibia', 'Windhoek', [17.08, -22.56], 'Africa', 825615, 'U', [2]],
  ['520', 'NR', 'Nauru', 'Yaren', [166.93, -0.55], 'Oceania', 21, 'UMI', [12]],
  ['524', 'NP', 'Nepal', 'Kathmandu', [85.32, 27.72], 'Asia', 147181, 'UL', [5.75]],
  ['528', 'NL', 'Netherlands', 'Amsterdam', [4.9, 52.37], 'Europe', 41543, 'U', [1]],
  ['540', 'NC', 'New Caledonia', 'Nouméa', [166.45, -22.27], 'Oceania', 18575, 'I', [11]],
  ['554', 'NZ', 'New Zealand', 'Wellington', [174.78, -41.29], 'Oceania', 268021, 'UI', [12]],
  ['558', 'NI', 'Nicaragua', 'Managua', [-86.25, 12.14], 'North America', 130373, 'U', [-6]],
  ['562', 'NE', 'Niger', 'Niamey', [2.11, 13.51], 'Africa', 1267000, 'UL', [1]],
  ['566', 'NG', 'Nigeria', 'Abuja', [7.49, 9.06], 'Africa', 923768, 'U', [1]],
  ['570', 'NU', 'Niue', 'Alofi', [-169.92, -19.05], 'Oceania', 260, 'I', [-11]],
  ['574', 'NF', 'Norfolk Island', 'Kingston', [167.96, -29.06], 'Oceania', 35, 'I', [11]],
  ['408', 'KP', 'North Korea', 'Pyongyang', [125.75, 39.04], 'Asia', 120538, 'U', [9]],
  ['807', 'MK', 'North Macedonia', 'Skopje', [21.43, 41.99], 'Europe', 25713, 'UL', [1]],
  ['NCY', 'CY', 'N. Cyprus', 'North Nicosia', [33.36, 35.2], 'Europe', 3355, 'I', [2]],
  ['580', 'MP', 'N. Mariana Is.', 'Saipan', [145.75, 15.19], 'Oceania', 464, 'I', [10]],
  ['578', 'NO', 'Norway', 'Oslo', [10.75, 59.91], 'Europe', 385207, 'U', [1]],

  // --- O ---
  ['512', 'OM', 'Oman', 'Muscat', [58.41, 23.59], 'Asia', 309500, 'U', [4]],

  // --- P ---
  ['586', 'PK', 'Pakistan', 'Islamabad', [73.05, 33.68], 'Asia', 881913, 'U', [5]],
  ['585', 'PW', 'Palau', 'Ngerulmud', [134.62, 7.5], 'Oceania', 459, 'UMI', [9]],
  ['275', 'PS', 'Palestine', 'Ramallah', [35.2, 31.9], 'Asia', 6020, '', [2]],
  ['591', 'PA', 'Panama', 'Panama City', [-79.52, 8.98], 'North America', 75417, 'U', [-5]],
  ['598', 'PG', 'Papua New Guinea', 'Port Moresby', [147.18, -9.44], 'Oceania', 462840, 'UI', [10]],
  ['600', 'PY', 'Paraguay', 'Asunción', [-57.58, -25.26], 'South America', 406752, 'UL', [-4]],
  ['604', 'PE', 'Peru', 'Lima', [-77.04, -12.05], 'South America', 1285216, 'U', [-5]],
  ['608', 'PH', 'Philippines', 'Manila', [120.98, 14.6], 'Asia', 300000, 'UI', [8]],
  ['612', 'PN', 'Pitcairn Is.', 'Adamstown', [-130.1, -25.07], 'Oceania', 47, 'I', [-8]],
  ['616', 'PL', 'Poland', 'Warsaw', [21.01, 52.23], 'Europe', 312696, 'U', [1]],
  ['620', 'PT', 'Portugal', 'Lisbon', [-9.14, 38.72], 'Europe', 92212, 'U', [0]],
  ['630', 'PR', 'Puerto Rico', 'San Juan', [-66.11, 18.47], 'North America', 9104, 'I', [-4]],

  // --- Q ---
  ['634', 'QA', 'Qatar', 'Doha', [51.53, 25.29], 'Asia', 11586, 'U', [3]],

  // --- R ---
  ['642', 'RO', 'Romania', 'Bucharest', [26.1, 44.43], 'Europe', 238397, 'U', [2]],
  ['643', 'RU', 'Russia', 'Moscow', [37.62, 55.76], 'Europe', 17098242, 'U', [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  ['646', 'RW', 'Rwanda', 'Kigali', [30.06, -1.94], 'Africa', 26338, 'UL', [2]],

  // --- S ---
  ['652', 'BL', 'St-Barthélemy', 'Gustavia', [-62.85, 17.9], 'North America', 21, 'I', [-4]],
  ['654', 'SH', 'Saint Helena', 'Jamestown', [-5.72, -15.92], 'Africa', 394, 'I', [0]],
  ['659', 'KN', 'St. Kitts and Nevis', 'Basseterre', [-62.73, 17.3], 'North America', 261, 'UMI', [-4]],
  ['662', 'LC', 'Saint Lucia', 'Castries', [-60.99, 14.01], 'North America', 616, 'UMI', [-4]],
  ['663', 'MF', 'St-Martin', 'Marigot', [-63.08, 18.07], 'North America', 53, 'I', [-4]],
  ['666', 'PM', 'St. Pierre and Miquelon', 'Saint-Pierre', [-56.17, 46.78], 'North America', 242, 'I', [-3]],
  ['670', 'VC', 'St. Vincent and the Grenadines', 'Kingstown', [-61.22, 13.16], 'North America', 389, 'UMI', [-4]],
  ['882', 'WS', 'Samoa', 'Apia', [-171.76, -13.83], 'Oceania', 2842, 'UI', [13]],
  ['674', 'SM', 'San Marino', 'San Marino', [12.45, 43.94], 'Europe', 61, 'UML', [1]],
  ['678', 'ST', 'São Tomé and Príncipe', 'São Tomé', [6.73, 0.34], 'Africa', 964, 'UMI', [0]],
  ['682', 'SA', 'Saudi Arabia', 'Riyadh', [46.68, 24.71], 'Asia', 2149690, 'U', [3]],
  ['686', 'SN', 'Senegal', 'Dakar', [-17.44, 14.69], 'Africa', 196722, 'U', [0]],
  ['688', 'RS', 'Serbia', 'Belgrade', [20.45, 44.79], 'Europe', 77474, 'UL', [1]],
  ['690', 'SC', 'Seychelles', 'Victoria', [55.45, -4.62], 'Africa', 459, 'UMI', [4]],
  ['SIA', 'IN', 'Siachen Glacier', '—', [77.1, 35.42], 'Asia', 2500, 'L', [5.5]],
  ['694', 'SL', 'Sierra Leone', 'Freetown', [-13.23, 8.48], 'Africa', 71740, 'U', [0]],
  ['702', 'SG', 'Singapore', 'Singapore', [103.82, 1.35], 'Asia', 734, 'UMI', [8]],
  ['534', 'SX', 'Sint Maarten', 'Philipsburg', [-63.05, 18.03], 'North America', 34, 'I', [-4]],
  ['703', 'SK', 'Slovakia', 'Bratislava', [17.11, 48.15], 'Europe', 49035, 'UL', [1]],
  ['705', 'SI', 'Slovenia', 'Ljubljana', [14.51, 46.06], 'Europe', 20273, 'U', [1]],
  ['090', 'SB', 'Solomon Islands', 'Honiara', [159.95, -9.43], 'Oceania', 28896, 'UI', [11]],
  ['706', 'SO', 'Somalia', 'Mogadishu', [45.34, 2.05], 'Africa', 637657, 'U', [3]],
  ['SOL', 'SO', 'Somaliland', 'Hargeisa', [44.07, 9.56], 'Africa', 176120, '', [3]],
  ['710', 'ZA', 'South Africa', 'Pretoria', [28.19, -25.75], 'Africa', 1221037, 'U', [2]],
  ['239', 'GS', 'S. Geo. and the Is.', 'King Edward Point', [-36.5, -54.28], 'Antarctica', 3903, 'I', [-2]],
  ['410', 'KR', 'South Korea', 'Seoul', [126.98, 37.57], 'Asia', 100210, 'U', [9]],
  ['728', 'SS', 'South Sudan', 'Juba', [31.58, 4.86], 'Africa', 619745, 'UL', [2]],
  ['724', 'ES', 'Spain', 'Madrid', [-3.7, 40.42], 'Europe', 505992, 'U', [1]],
  ['144', 'LK', 'Sri Lanka', 'Colombo', [79.86, 6.93], 'Asia', 65610, 'UI', [5.5]],
  ['729', 'SD', 'Sudan', 'Khartoum', [32.56, 15.5], 'Africa', 1886068, 'U', [2]],
  ['740', 'SR', 'Suriname', 'Paramaribo', [-55.2, 5.85], 'South America', 163820, 'U', [-3]],
  ['752', 'SE', 'Sweden', 'Stockholm', [18.07, 59.33], 'Europe', 450295, 'U', [1]],
  ['756', 'CH', 'Switzerland', 'Bern', [7.45, 46.95], 'Europe', 41285, 'UL', [1]],
  ['760', 'SY', 'Syria', 'Damascus', [36.28, 33.51], 'Asia', 185180, 'U', [3]],

  // --- T ---
  ['158', 'TW', 'Taiwan', 'Taipei', [121.57, 25.03], 'Asia', 36197, 'I', [8]],
  ['762', 'TJ', 'Tajikistan', 'Dushanbe', [68.79, 38.56], 'Asia', 143100, 'UL', [5]],
  ['834', 'TZ', 'Tanzania', 'Dodoma', [35.75, -6.16], 'Africa', 945087, 'U', [3]],
  ['764', 'TH', 'Thailand', 'Bangkok', [100.5, 13.76], 'Asia', 513120, 'U', [7]],
  ['626', 'TL', 'Timor-Leste', 'Dili', [125.57, -8.56], 'Asia', 14874, 'UI', [9]],
  ['768', 'TG', 'Togo', 'Lomé', [1.22, 6.13], 'Africa', 56785, 'U', [0]],
  ['776', 'TO', 'Tonga', "Nuku'alofa", [-175.2, -21.14], 'Oceania', 747, 'UMI', [13]],
  ['780', 'TT', 'Trinidad and Tobago', 'Port of Spain', [-61.52, 10.65], 'North America', 5130, 'UI', [-4]],
  ['788', 'TN', 'Tunisia', 'Tunis', [10.18, 36.81], 'Africa', 163610, 'U', [1]],
  ['792', 'TR', 'Turkey', 'Ankara', [32.86, 39.93], 'Asia', 783562, 'U', [3]],
  ['795', 'TM', 'Turkmenistan', 'Ashgabat', [58.33, 37.96], 'Asia', 488100, 'UL', [5]],
  ['796', 'TC', 'Turks and Caicos Is.', 'Cockburn Town', [-71.14, 21.46], 'North America', 948, 'I', [-5]],
  ['798', 'TV', 'Tuvalu', 'Funafuti', [179.2, -8.52], 'Oceania', 26, 'UMI', [12]],

  // --- U ---
  ['800', 'UG', 'Uganda', 'Kampala', [32.58, 0.35], 'Africa', 241038, 'UL', [3]],
  ['804', 'UA', 'Ukraine', 'Kyiv', [30.52, 50.45], 'Europe', 603550, 'U', [2]],
  ['784', 'AE', 'United Arab Emirates', 'Abu Dhabi', [54.37, 24.45], 'Asia', 83600, 'U', [4]],
  ['826', 'GB', 'United Kingdom', 'London', [-0.13, 51.51], 'Europe', 242495, 'UI', [0]],
  ['840', 'US', 'United States', 'Washington, D.C.', [-77.04, 38.91], 'North America', 9833517, 'U', [-10, -9, -8, -7, -6, -5]],
  ['850', 'VI', 'U.S. Virgin Is.', 'Charlotte Amalie', [-64.93, 18.34], 'North America', 346, 'I', [-4]],
  ['858', 'UY', 'Uruguay', 'Montevideo', [-56.16, -34.9], 'South America', 176215, 'U', [-3]],
  ['860', 'UZ', 'Uzbekistan', 'Tashkent', [69.24, 41.3], 'Asia', 447400, 'UL', [5]],

  // --- V ---
  ['548', 'VU', 'Vanuatu', 'Port Vila', [168.32, -17.73], 'Oceania', 12189, 'UI', [11]],
  ['336', 'VA', 'Vatican City', 'Vatican City', [12.45, 41.9], 'Europe', 0.44, 'ML', [1]],
  ['862', 'VE', 'Venezuela', 'Caracas', [-66.9, 10.48], 'South America', 916445, 'U', [-4]],
  ['704', 'VN', 'Vietnam', 'Hanoi', [105.83, 21.03], 'Asia', 331212, 'U', [7]],

  // --- W ---
  ['876', 'WF', 'Wallis and Futuna Is.', 'Mata-Utu', [-176.17, -13.28], 'Oceania', 142, 'I', [12]],
  ['732', 'EH', 'W. Sahara', 'Laayoune', [-13.2, 27.15], 'Africa', 266000, '', [1]],

  // --- Y ---
  ['887', 'YE', 'Yemen', "Sana'a", [44.21, 15.37], 'Asia', 527968, 'U', [3]],

  // --- Z ---
  ['894', 'ZM', 'Zambia', 'Lusaka', [28.28, -15.39], 'Africa', 752618, 'UL', [2]],
  ['716', 'ZW', 'Zimbabwe', 'Harare', [31.05, -17.83], 'Africa', 390757, 'UL', [2]],
];

export const COUNTRIES_META: CountryMeta[] = RAW_COUNTRIES.map(
  ([id, iso2, name, capital, capitalCoords, continent, areaKm2, flags, utcOffsets]) => ({
    id,
    iso2,
    name,
    capital,
    capitalCoords,
    continent,
    areaKm2,
    isUN193: flags.includes('U'),
    isMicrostate: flags.includes('M'),
    isIsland: flags.includes('I'),
    isLandlocked: flags.includes('L'),
    utcOffsets,
  }),
);

export const MICROSTATE_LOUPE_GROUPS: MicrostateLoupeGroup[] = [
  {
    id: 'europe',
    label: 'European Microstates',
    shortLabel: 'Europe',
    countryIds: ['020', '438', '442', '470', '492', '674', '336'],
  },
  {
    id: 'caribbean',
    label: 'Caribbean Islands',
    shortLabel: 'Caribbean',
    countryIds: ['028', '052', '212', '308', '659', '662', '670', '780'],
  },
  {
    id: 'gulf_indian',
    label: 'Gulf, Singapore & Indian Ocean',
    shortLabel: 'Gulf & Indian',
    countryIds: ['048', '096', '174', '462', '480', '634', '690', '702'],
  },
  {
    id: 'pacific',
    label: 'Pacific Microstates',
    shortLabel: 'Pacific',
    countryIds: ['296', '584', '583', '520', '585', '882', '776', '798', '548'],
  },
];
