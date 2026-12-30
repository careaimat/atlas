import type { CityCatalogEntry } from '../types/atlas';
import { COUNTRIES_META } from './countriesMeta';
import { GAZETTEER_RAW } from './gazetteer';

const EARTH_RADIUS_KM = 6371.0088;

/** Lower-cases and strips accents, so "sao" finds São Paulo. */
export function foldText(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function slugifyCity(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function makeWikiTitle(value: string): string {
  return value.trim().replace(/\s+/g, '_');
}

function makeCityId(iso2: string, name: string, fallbackCountryId: string): string {
  const isoSlug = slugifyCity(iso2 || fallbackCountryId) || fallbackCountryId.toLowerCase();
  const citySlug = slugifyCity(name) || 'city';
  return `city-${isoSlug}-${citySlug}`;
}

/**
 * Curated major non-capital travel destinations:
 * [countryId, name, [lon, lat], wikiTitle?, region?]
 */
type CuratedCityRow = [
  countryId: string,
  name: string,
  coords: [number, number],
  wikiTitle?: string,
  region?: string,
];

const CURATED_NON_CAPITALS: CuratedCityRow[] = [
  // United States (840)
  ['840', 'New York', [-74.006, 40.7128], 'New_York_City', 'Northeast'],
  ['840', 'Los Angeles', [-118.2437, 34.0522], 'Los_Angeles', 'West Coast'],
  ['840', 'San Francisco', [-122.4194, 37.7749], 'San_Francisco', 'West Coast'],
  ['840', 'Chicago', [-87.6298, 41.8781], 'Chicago', 'Midwest'],
  ['840', 'Miami', [-80.1918, 25.7617], 'Miami', 'Southeast'],
  ['840', 'Seattle', [-122.3321, 47.6062], 'Seattle', 'Pacific Northwest'],
  ['840', 'Las Vegas', [-115.1398, 36.1699], 'Las_Vegas', 'Southwest'],
  ['840', 'Honolulu', [-157.8583, 21.3069], 'Honolulu', 'Hawaii'],
  ['840', 'Boston', [-71.0589, 42.3601], 'Boston', 'Northeast'],
  ['840', 'New Orleans', [-90.0715, 29.9511], 'New_Orleans', 'South'],
  ['840', 'Austin', [-97.7431, 30.2672], 'Austin,_Texas', 'Texas'],
  ['840', 'Denver', [-104.9903, 39.7392], 'Denver', 'Mountain West'],
  ['840', 'Philadelphia', [-75.1652, 39.9526], 'Philadelphia', 'Northeast'],
  ['840', 'San Diego', [-117.1611, 32.7157], 'San_Diego', 'West Coast'],
  ['840', 'Anchorage', [-149.9003, 61.2181], 'Anchorage,_Alaska', 'Alaska'],

  // Canada (124)
  ['124', 'Toronto', [-79.3832, 43.6532], 'Toronto', 'Ontario'],
  ['124', 'Vancouver', [-123.1207, 49.2827], 'Vancouver', 'British Columbia'],
  ['124', 'Montreal', [-73.5673, 45.5017], 'Montreal', 'Quebec'],
  ['124', 'Quebec City', [-71.208, 46.8139], 'Quebec_City', 'Quebec'],
  ['124', 'Calgary', [-114.0719, 51.0447], 'Calgary', 'Alberta'],
  ['124', 'Banff', [-115.5708, 51.1784], 'Banff,_Alberta', 'Alberta'],
  ['124', 'Halifax', [-63.5752, 44.6488], 'Halifax,_Nova_Scotia', 'Atlantic'],

  // Mexico (484)
  ['484', 'Cancún', [-86.8515, 21.1619], 'Cancún', 'Yucatán'],
  ['484', 'Guadalajara', [-103.3496, 20.6597], 'Guadalajara', 'Jalisco'],
  ['484', 'Oaxaca', [-96.7266, 17.0732], 'Oaxaca_City', 'Oaxaca'],
  ['484', 'Monterrey', [-100.3161, 25.6866], 'Monterrey', 'Nuevo León'],
  ['484', 'Mérida', [-89.5926, 20.9674], 'Mérida,_Yucatán', 'Yucatán'],

  // Spain (724)
  ['724', 'Barcelona', [2.1734, 41.3851], 'Barcelona', 'Catalonia'],
  ['724', 'Seville', [-5.9845, 37.3891], 'Seville', 'Andalusia'],
  ['724', 'Valencia', [-0.3763, 39.4699], 'Valencia', 'Valencia'],
  ['724', 'Bilbao', [-2.935, 43.263], 'Bilbao', 'Basque Country'],
  ['724', 'Palma de Mallorca', [2.6502, 39.5696], 'Palma_de_Mallorca', 'Balearic Islands'],
  ['724', 'Granada', [-3.5986, 37.1773], 'Granada', 'Andalusia'],
  ['724', 'San Sebastián', [-1.9812, 43.3183], 'San_Sebastián', 'Basque Country'],
  ['724', 'Málaga', [-4.4214, 36.7213], 'Málaga', 'Andalusia'],

  // Italy (380)
  ['380', 'Milan', [9.19, 45.4642], 'Milan', 'Lombardy'],
  ['380', 'Venice', [12.3155, 45.4408], 'Venice', 'Veneto'],
  ['380', 'Florence', [11.2558, 43.7696], 'Florence', 'Tuscany'],
  ['380', 'Naples', [14.2681, 40.8518], 'Naples', 'Campania'],
  ['380', 'Palermo', [13.3615, 38.1157], 'Palermo', 'Sicily'],
  ['380', 'Bologna', [11.3426, 44.4949], 'Bologna', 'Emilia-Romagna'],
  ['380', 'Turin', [7.6869, 45.0703], 'Turin', 'Piedmont'],
  ['380', 'Verona', [10.9916, 45.4384], 'Verona', 'Veneto'],

  // France (250)
  ['250', 'Lyon', [4.8357, 45.764], 'Lyon', 'Auvergne-Rhône-Alpes'],
  ['250', 'Marseille', [5.3698, 43.2965], 'Marseille', 'Provence'],
  ['250', 'Nice', [7.262, 43.7102], 'Nice', 'Côte d’Azur'],
  ['250', 'Bordeaux', [-0.5792, 44.8378], 'Bordeaux', 'Nouvelle-Aquitaine'],
  ['250', 'Strasbourg', [7.7521, 48.5734], 'Strasbourg', 'Alsace'],
  ['250', 'Toulouse', [1.4442, 43.6047], 'Toulouse', 'Occitanie'],
  ['250', 'Chamonix', [6.8694, 45.9237], 'Chamonix', 'Alps'],

  // Germany (276)
  ['276', 'Munich', [11.582, 48.1351], 'Munich', 'Bavaria'],
  ['276', 'Hamburg', [9.9937, 53.5511], 'Hamburg', 'Northern Germany'],
  ['276', 'Frankfurt', [8.6821, 50.1109], 'Frankfurt', 'Hesse'],
  ['276', 'Cologne', [6.9603, 50.9375], 'Cologne', 'North Rhine-Westphalia'],
  ['276', 'Dresden', [13.7373, 51.0504], 'Dresden', 'Saxony'],
  ['276', 'Stuttgart', [9.1829, 48.7758], 'Stuttgart', 'Baden-Württemberg'],

  // United Kingdom (826)
  ['826', 'Edinburgh', [-3.1883, 55.9533], 'Edinburgh', 'Scotland'],
  ['826', 'Manchester', [-2.2426, 53.4808], 'Manchester', 'England'],
  ['826', 'Liverpool', [-2.9916, 53.4084], 'Liverpool', 'England'],
  ['826', 'Oxford', [-1.2577, 51.752], 'Oxford', 'England'],
  ['826', 'Bath', [-2.359, 51.3758], 'Bath,_Somerset', 'England'],
  ['826', 'Glasgow', [-4.2518, 55.8642], 'Glasgow', 'Scotland'],
  ['826', 'Belfast', [-5.9301, 54.5973], 'Belfast', 'Northern Ireland'],

  // Switzerland (756)
  ['756', 'Zurich', [8.5417, 47.3769], 'Zurich', 'Zurich'],
  ['756', 'Geneva', [6.1432, 46.2044], 'Geneva', 'Lake Geneva'],
  ['756', 'Basel', [7.5886, 47.5596], 'Basel', 'Basel'],
  ['756', 'Lucerne', [8.3093, 47.0502], 'Lucerne', 'Central Switzerland'],
  ['756', 'Zermatt', [7.7491, 46.0207], 'Zermatt', 'Valais'],

  // Portugal (620)
  ['620', 'Porto', [-8.6291, 41.1579], 'Porto', 'North'],
  ['620', 'Faro', [-7.9304, 37.0194], 'Faro,_Portugal', 'Algarve'],
  ['620', 'Funchal', [-16.9082, 32.6669], 'Funchal', 'Madeira'],

  // Greece (300)
  ['300', 'Thessaloniki', [22.9444, 40.6401], 'Thessaloniki', 'Macedonia'],
  ['300', 'Santorini', [25.4615, 36.3932], 'Santorini', 'Cyclades'],
  ['300', 'Mykonos', [25.3289, 37.4467], 'Mykonos', 'Cyclades'],
  ['300', 'Heraklion', [25.1442, 35.3387], 'Heraklion', 'Crete'],
  ['300', 'Rhodes', [28.2278, 36.4341], 'Rhodes', 'Dodecanese'],

  // Croatia (191)
  ['191', 'Split', [16.4402, 43.5081], 'Split,_Croatia', 'Dalmatia'],
  ['191', 'Dubrovnik', [18.0944, 42.6507], 'Dubrovnik', 'Dalmatia'],

  // Poland (616)
  ['616', 'Kraków', [19.945, 50.0647], 'Kraków', 'Lesser Poland'],
  ['616', 'Gdańsk', [18.6466, 54.352], 'Gdańsk', 'Pomerania'],
  ['616', 'Wrocław', [17.0385, 51.1079], 'Wrocław', 'Lower Silesia'],

  // Belgium (056) & Netherlands (528)
  ['056', 'Antwerp', [4.4025, 51.2194], 'Antwerp', 'Flanders'],
  ['056', 'Bruges', [3.2247, 51.2093], 'Bruges', 'Flanders'],
  ['056', 'Ghent', [3.7174, 51.0543], 'Ghent', 'Flanders'],
  ['528', 'Rotterdam', [4.4777, 51.9244], 'Rotterdam', 'South Holland'],
  ['528', 'Utrecht', [5.1214, 52.0907], 'Utrecht', 'Utrecht'],
  ['528', 'Maastricht', [5.691, 50.8514], 'Maastricht', 'Limburg'],

  // Nordics, Ireland, Austria, Czechia
  ['752', 'Gothenburg', [11.9746, 57.7089], 'Gothenburg', 'West Sweden'],
  ['752', 'Malmö', [13.0038, 55.605], 'Malmö', 'Skåne'],
  ['578', 'Bergen', [5.3221, 60.3913], 'Bergen', 'Vestland'],
  ['578', 'Tromsø', [18.9553, 69.6492], 'Tromsø', 'Arctic Norway'],
  ['246', 'Tampere', [23.761, 61.4978], 'Tampere', 'Pirkanmaa'],
  ['246', 'Turku', [22.2666, 60.4518], 'Turku', 'Southwest Finland'],
  ['246', 'Rovaniemi', [25.7294, 66.5039], 'Rovaniemi', 'Lapland'],
  ['372', 'Cork', [-8.4863, 51.8969], 'Cork_(city)', 'Munster'],
  ['372', 'Galway', [-9.0568, 53.2707], 'Galway', 'Connacht'],
  ['040', 'Salzburg', [13.055, 47.8095], 'Salzburg', 'Salzburg'],
  ['040', 'Innsbruck', [11.4041, 47.2692], 'Innsbruck', 'Tyrol'],
  ['203', 'Český Krumlov', [14.3152, 48.8127], 'Český_Krumlov', 'South Bohemia'],
  ['203', 'Brno', [16.6068, 49.1951], 'Brno', 'Moravia'],

  // Eurasia: Turkey (792), Russia (643), Central Asia
  ['792', 'Istanbul', [28.9784, 41.0082], 'Istanbul', 'Marmara'],
  ['792', 'Izmir', [27.1428, 38.4237], 'İzmir', 'Aegean'],
  ['792', 'Antalya', [30.7133, 36.8969], 'Antalya', 'Mediterranean'],
  ['792', 'Cappadocia', [34.853, 38.6431], 'Cappadocia', 'Central Anatolia'],
  ['643', 'St. Petersburg', [30.3351, 59.9343], 'Saint_Petersburg', 'Northwest'],
  ['643', 'Kazan', [49.1064, 55.8304], 'Kazan', 'Volga'],
  ['643', 'Sochi', [39.7231, 43.5855], 'Sochi', 'Black Sea'],
  ['643', 'Vladivostok', [131.8869, 43.1198], 'Vladivostok', 'Far East'],
  ['643', 'Yekaterinburg', [60.6057, 56.8389], 'Yekaterinburg', 'Urals'],
  ['398', 'Almaty', [76.8897, 43.2389], 'Almaty', 'Southeast'],
  ['860', 'Samarkand', [66.9597, 39.6542], 'Samarkand', 'Silk Road'],
  ['860', 'Bukhara', [64.4207, 39.7747], 'Bukhara', 'Silk Road'],
  ['268', 'Batumi', [41.6367, 41.6168], 'Batumi', 'Adjara'],

  // Middle East
  ['784', 'Dubai', [55.2708, 25.2048], 'Dubai', 'Dubai'],
  ['784', 'Sharjah', [55.4209, 25.3463], 'Sharjah', 'Sharjah'],
  ['682', 'Jeddah', [39.1925, 21.4858], 'Jeddah', 'Hejaz'],
  ['682', 'Mecca', [39.8579, 21.3891], 'Mecca', 'Hejaz'],
  ['376', 'Tel Aviv', [34.7818, 32.0853], 'Tel_Aviv', 'Central'],
  ['400', 'Petra', [35.4444, 30.3285], 'Petra', 'Ma’an'],
  ['512', 'Salalah', [54.0924, 17.0151], 'Salalah', 'Dhofar'],

  // South Asia
  ['356', 'Mumbai', [72.8777, 19.076], 'Mumbai', 'Maharashtra'],
  ['356', 'Bengaluru', [77.5946, 12.9716], 'Bangalore', 'Karnataka'],
  ['356', 'Jaipur', [75.7873, 26.9124], 'Jaipur', 'Rajasthan'],
  ['356', 'Goa', [73.8567, 15.2993], 'Goa', 'Konkan'],
  ['356', 'Varanasi', [82.9739, 25.3176], 'Varanasi', 'Uttar Pradesh'],
  ['356', 'Kolkata', [88.3639, 22.5726], 'Kolkata', 'West Bengal'],
  ['356', 'Chennai', [80.2707, 13.0827], 'Chennai', 'Tamil Nadu'],
  ['356', 'Agra', [78.0081, 27.1767], 'Agra', 'Uttar Pradesh'],
  ['586', 'Lahore', [74.3436, 31.5497], 'Lahore', 'Punjab'],
  ['586', 'Karachi', [67.0011, 24.8607], 'Karachi', 'Sindh'],
  ['144', 'Galle', [80.221, 6.0535], 'Galle', 'Southern'],
  ['524', 'Pokhara', [83.9856, 28.2096], 'Pokhara', 'Gandaki'],

  // East Asia
  ['156', 'Shanghai', [121.4737, 31.2304], 'Shanghai', 'East China'],
  ['156', 'Chengdu', [104.0668, 30.5728], 'Chengdu', 'Sichuan'],
  ['156', "Xi'an", [108.9398, 34.3416], "Xi'an", 'Shaanxi'],
  ['156', 'Shenzhen', [114.0579, 22.5431], 'Shenzhen', 'Guangdong'],
  ['156', 'Guangzhou', [113.2644, 23.1291], 'Guangzhou', 'Guangdong'],
  ['156', 'Hangzhou', [120.1551, 30.2741], 'Hangzhou', 'Zhejiang'],
  ['156', 'Guilin', [110.29, 25.2744], 'Guilin', 'Guangxi'],
  ['392', 'Kyoto', [135.7681, 35.0116], 'Kyoto', 'Kansai'],
  ['392', 'Osaka', [135.5023, 34.6937], 'Osaka', 'Kansai'],
  ['392', 'Sapporo', [141.3545, 43.0618], 'Sapporo', 'Hokkaido'],
  ['392', 'Fukuoka', [130.4017, 33.5902], 'Fukuoka', 'Kyushu'],
  ['392', 'Hiroshima', [132.4553, 34.3853], 'Hiroshima', 'Chugoku'],
  ['392', 'Nara', [135.8048, 34.6851], 'Nara', 'Kansai'],
  ['392', 'Naha', [127.6792, 26.2124], 'Naha', 'Okinawa'],
  ['410', 'Busan', [129.0756, 35.1796], 'Busan', 'Yeongnam'],
  ['410', 'Jeju', [126.5312, 33.4996], 'Jeju_City', 'Jeju Island'],
  ['158', 'Kaohsiung', [120.3014, 22.6273], 'Kaohsiung', 'Southern Taiwan'],

  // Southeast Asia
  ['764', 'Chiang Mai', [98.9853, 18.7883], 'Chiang_Mai', 'North'],
  ['764', 'Phuket', [98.3923, 7.8804], 'Phuket_province', 'Andaman'],
  ['764', 'Krabi', [98.9063, 8.0863], 'Krabi', 'Andaman'],
  ['764', 'Pattaya', [100.8825, 12.9236], 'Pattaya', 'Gulf'],
  ['704', 'Ho Chi Minh City', [106.6297, 10.8231], 'Ho_Chi_Minh_City', 'South'],
  ['704', 'Da Nang', [108.2022, 16.0544], 'Da_Nang', 'Central'],
  ['704', 'Hoi An', [108.338, 15.8801], 'Hội_An', 'Central'],
  ['116', 'Siem Reap', [103.856, 13.3633], 'Siem_Reap', 'Angkor'],
  ['458', 'Penang', [100.3327, 5.4141], 'George_Town,_Penang', 'Peninsular'],
  ['458', 'Kota Kinabalu', [116.0753, 5.9804], 'Kota_Kinabalu', 'Borneo'],
  ['360', 'Denpasar', [115.2126, -8.6705], 'Bali', 'Bali'],
  ['360', 'Yogyakarta', [110.3695, -7.7956], 'Yogyakarta', 'Java'],
  ['360', 'Surabaya', [112.7521, -7.2575], 'Surabaya', 'Java'],
  ['608', 'Cebu', [123.8854, 10.3157], 'Cebu_City', 'Visayas'],
  ['608', 'Boracay', [121.9248, 11.9674], 'Boracay', 'Visayas'],
  ['608', 'Davao', [125.6131, 7.0731], 'Davao_City', 'Mindanao'],

  // Africa
  ['710', 'Cape Town', [18.4241, -33.9249], 'Cape_Town', 'Western Cape'],
  ['710', 'Johannesburg', [28.0473, -26.2041], 'Johannesburg', 'Gauteng'],
  ['710', 'Durban', [31.0218, -29.8587], 'Durban', 'KwaZulu-Natal'],
  ['504', 'Marrakech', [-7.9811, 31.6295], 'Marrakesh', 'Atlas'],
  ['504', 'Casablanca', [-7.5898, 33.5731], 'Casablanca', 'Atlantic'],
  ['504', 'Fez', [-5.0003, 34.0331], 'Fez,_Morocco', 'North'],
  ['504', 'Tangier', [-5.834, 35.7595], 'Tangier', 'Strait'],
  ['504', 'Essaouira', [-9.7595, 31.5085], 'Essaouira', 'Atlantic'],
  ['818', 'Alexandria', [29.9187, 31.2001], 'Alexandria', 'Mediterranean'],
  ['818', 'Luxor', [32.6396, 25.6872], 'Luxor', 'Upper Egypt'],
  ['818', 'Sharm el-Sheikh', [34.33, 27.9158], 'Sharm_El_Sheikh', 'Sinai'],
  ['404', 'Mombasa', [39.6682, -4.0435], 'Mombasa', 'Coast'],
  ['834', 'Zanzibar', [39.1979, -6.1659], 'Zanzibar_City', 'Zanzibar'],
  ['566', 'Lagos', [3.3792, 6.5244], 'Lagos', 'Southwest'],
  ['716', 'Victoria Falls', [25.8307, -17.9243], 'Victoria_Falls,_Zimbabwe', 'Matabeleland'],

  // South America
  ['076', 'Rio de Janeiro', [-43.1729, -22.9068], 'Rio_de_Janeiro', 'Southeast'],
  ['076', 'São Paulo', [-46.6333, -23.5505], 'São_Paulo', 'Southeast'],
  ['076', 'Salvador', [-38.5014, -12.9777], 'Salvador,_Bahia', 'Northeast'],
  ['076', 'Florianópolis', [-48.548, -27.5954], 'Florianópolis', 'South'],
  ['170', 'Medellín', [-75.5636, 6.2518], 'Medellín', 'Antioquia'],
  ['170', 'Cartagena', [-75.4794, 10.391], 'Cartagena,_Colombia', 'Caribbean'],
  ['604', 'Cusco', [-71.9675, -13.5319], 'Cusco', 'Andes'],
  ['604', 'Arequipa', [-71.5375, -16.409], 'Arequipa', 'South'],
  ['218', 'Guayaquil', [-79.8891, -2.1709], 'Guayaquil', 'Coast'],
  ['032', 'Mendoza', [-68.8458, -32.8895], 'Mendoza,_Argentina', 'Cuyo'],
  ['032', 'Bariloche', [-71.3103, -41.1335], 'Bariloche', 'Patagonia'],
  ['032', 'Córdoba', [-64.1888, -31.4201], 'Córdoba,_Argentina', 'Central'],
  ['152', 'Valparaíso', [-71.6127, -33.0472], 'Valparaíso', 'Central'],
  ['152', 'Punta Arenas', [-70.9171, -53.1638], 'Punta_Arenas', 'Patagonia'],

  // Oceania
  ['036', 'Sydney', [151.2093, -33.8688], 'Sydney', 'New South Wales'],
  ['036', 'Melbourne', [144.9631, -37.8136], 'Melbourne', 'Victoria'],
  ['036', 'Brisbane', [153.0251, -27.4698], 'Brisbane', 'Queensland'],
  ['036', 'Perth', [115.8605, -31.9505], 'Perth', 'Western Australia'],
  ['036', 'Adelaide', [138.6007, -34.9285], 'Adelaide', 'South Australia'],
  ['036', 'Cairns', [145.7781, -16.9186], 'Cairns', 'Queensland'],
  ['036', 'Gold Coast', [153.4, -28.0167], 'Gold_Coast,_Queensland', 'Queensland'],
  ['554', 'Auckland', [174.7633, -36.8485], 'Auckland', 'North Island'],
  ['554', 'Queenstown', [168.6626, -45.0312], 'Queenstown,_New_Zealand', 'South Island'],
  ['554', 'Christchurch', [172.6362, -43.5321], 'Christchurch', 'South Island'],
  ['554', 'Rotorua', [176.2497, -38.1368], 'Rotorua', 'North Island'],
  ['242', 'Nadi', [177.4167, -17.8], 'Nadi', 'Viti Levu'],
];

const metaById = new Map(COUNTRIES_META.map((m) => [m.id, m]));

const catalog: CityCatalogEntry[] = [];
const seenIds = new Set<string>();
const seenCountryCityKey = new Set<string>();

function addEntry(entry: CityCatalogEntry): void {
  const normKey = `${entry.countryId}::${slugifyCity(entry.name)}`;
  if (seenCountryCityKey.has(normKey)) return;

  let finalId = entry.id;
  if (seenIds.has(finalId)) {
    finalId = `${entry.id}-${entry.countryId.toLowerCase()}`;
  }
  if (seenIds.has(finalId)) return;

  seenIds.add(finalId);
  seenCountryCityKey.add(normKey);
  catalog.push({ ...entry, id: finalId });
}

// 1. All world capitals from COUNTRIES_META
for (const meta of COUNTRIES_META) {
  const cap = meta.capital.trim();
  if (!cap || cap === '—' || cap === '-') continue;
  addEntry({
    id: makeCityId(meta.iso2, cap, meta.id),
    name: cap,
    countryId: meta.id,
    coords: meta.capitalCoords,
    isCapital: true,
    wikiTitle: makeWikiTitle(cap),
    region: meta.continent,
  });
}

// 2. Curated major non-capital travel destinations
for (const [countryId, name, coords, wikiTitle, region] of CURATED_NON_CAPITALS) {
  const meta = metaById.get(countryId);
  if (!meta) continue;
  addEntry({
    id: makeCityId(meta.iso2, name, countryId),
    name,
    countryId,
    coords,
    isCapital: false,
    wikiTitle: wikiTitle ?? makeWikiTitle(name),
    region: region ?? meta.continent,
  });
}

// 3. Every other sizeable city, from the GeoNames gazetteer
const US_STATES =
  'AL:Alabama,AK:Alaska,AZ:Arizona,AR:Arkansas,CA:California,CO:Colorado,CT:Connecticut,DE:Delaware,DC:Washington DC,FL:Florida,GA:Georgia,HI:Hawaii,ID:Idaho,IL:Illinois,IN:Indiana,IA:Iowa,KS:Kansas,KY:Kentucky,LA:Louisiana,ME:Maine,MD:Maryland,MA:Massachusetts,MI:Michigan,MN:Minnesota,MS:Mississippi,MO:Missouri,MT:Montana,NE:Nebraska,NV:Nevada,NH:New Hampshire,NJ:New Jersey,NM:New Mexico,NY:New York,NC:North Carolina,ND:North Dakota,OH:Ohio,OK:Oklahoma,OR:Oregon,PA:Pennsylvania,RI:Rhode Island,SC:South Carolina,SD:South Dakota,TN:Tennessee,TX:Texas,UT:Utah,VT:Vermont,VA:Virginia,WA:Washington,WV:West Virginia,WI:Wisconsin,WY:Wyoming';
const stateNames = new Map(US_STATES.split(',').map((row) => row.split(':') as [string, string]));

const countryIdByIso = new Map<string, string>();
for (const meta of COUNTRIES_META) {
  if (!countryIdByIso.has(meta.iso2) || meta.isUN193) countryIdByIso.set(meta.iso2, meta.id);
}

/** Places closer than this to a hand-picked city are the same city under another spelling. */
const SAME_PLACE_KM = 12;
const curatedByCell = new Map<string, [number, number][]>();
for (const city of catalog) {
  const key = `${Math.floor(city.coords[0])},${Math.floor(city.coords[1])}`;
  const cell = curatedByCell.get(key);
  if (cell) cell.push(city.coords);
  else curatedByCell.set(key, [city.coords]);
}

function isAlreadyCurated(coords: [number, number]): boolean {
  const cx = Math.floor(coords[0]);
  const cy = Math.floor(coords[1]);
  for (let dx = -1; dx <= 1; dx += 1) {
    for (let dy = -1; dy <= 1; dy += 1) {
      const cell = curatedByCell.get(`${cx + dx},${cy + dy}`);
      if (cell?.some((c) => getHaversineKm(c, coords) <= SAME_PLACE_KM)) return true;
    }
  }
  return false;
}

for (const line of GAZETTEER_RAW.split('\n')) {
  const split = line.indexOf('|');
  const iso2 = line.slice(0, split);
  const countryId = countryIdByIso.get(iso2);
  if (!countryId) continue;
  for (const row of line.slice(split + 1).split(';')) {
    const [name, lon, lat, pop, state] = row.split('~');
    const coords: [number, number] = [Number(lon), Number(lat)];
    if (isAlreadyCurated(coords)) continue;
    const stateName = state ? stateNames.get(state) : undefined;
    addEntry({
      id: makeCityId(iso2, name, countryId),
      name,
      countryId,
      coords,
      isCapital: false,
      wikiTitle: stateName ? makeWikiTitle(`${name}, ${stateName}`) : undefined,
      region: stateName,
      populationK: Number(pop),
    });
  }
}

catalog.sort((a, b) => a.name.localeCompare(b.name));

export const CITIES_CATALOG: CityCatalogEntry[] = catalog;

export const CITIES_BY_ID: Record<string, CityCatalogEntry> = {};
export const CITIES_BY_COUNTRY: Record<string, CityCatalogEntry[]> = {};

for (const city of CITIES_CATALOG) {
  CITIES_BY_ID[city.id] = city;
  if (!CITIES_BY_COUNTRY[city.countryId]) {
    CITIES_BY_COUNTRY[city.countryId] = [];
  }
  CITIES_BY_COUNTRY[city.countryId].push(city);
}

// Capital first, then the hand-picked destinations, then everything else by size
for (const countryId of Object.keys(CITIES_BY_COUNTRY)) {
  CITIES_BY_COUNTRY[countryId].sort((a, b) => {
    if (Boolean(a.isCapital) !== Boolean(b.isCapital)) {
      return a.isCapital ? -1 : 1;
    }
    if (a.populationK !== b.populationK) {
      return (b.populationK ?? Infinity) - (a.populationK ?? Infinity);
    }
    return a.name.localeCompare(b.name);
  });
}

export function getCityDisplayLabel(city: Pick<CityCatalogEntry, 'name' | 'countryId'>): string {
  const meta = metaById.get(city.countryId);
  return meta ? `${city.name}, ${meta.name}` : city.name;
}

export function getHaversineKm(a: [number, number], b: [number, number]): number {
  const [lon1, lat1] = a;
  const [lon2, lat2] = b;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const rLat1 = toRad(lat1);
  const rLat2 = toRad(lat2);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const h = sinDLat * sinDLat + Math.cos(rLat1) * Math.cos(rLat2) * sinDLon * sinDLon;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
  return Math.round(EARTH_RADIUS_KM * c);
}

export function formatCoords(coords: [number, number]): string {
  const [lon, lat] = coords;
  const latDir = lat >= 0 ? 'N' : 'S';
  const lonDir = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(2)}° ${latDir}, ${Math.abs(lon).toFixed(2)}° ${lonDir}`;
}
