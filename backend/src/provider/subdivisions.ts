// First-level subdivisions (states, provinces, regions) with their ISO country codes, one per line as
// "CC<tab>name" or "CC<tab>name<tab>ASCII name". Trimmed from GeoNames' admin1CodesASCII.txt
// (https://download.geonames.org/export/dump/), downloaded 2026-10-20, licensed CC BY 4.0 (https://www.geonames.org/).
// Regenerate by keeping the country prefix of each code and the two name columns; nothing else is used.
export const SUBDIVISIONS = `
AD	Andorra la Vella
AD	Canillo
AD	Encamp
AD	Escaldes-Engordany
AD	La Massana
AD	Ordino
AD	Sant Julià de Loria	Sant Julia de Loria
AE	Abu Dhabi
AE	Ajman
AE	Dubai
AE	Fujairah
AE	Ras Al Khaimah
AE	Sharjah
AE	Umm Al Quwain
AF	Badakhshan
AF	Badghis
AF	Baghlan
AF	Balkh
AF	Bamyan
AF	Daykundi
AF	Farah
AF	Faryab
AF	Ghazni
AF	Ghowr
AF	Helmand
AF	Herat
AF	Jowzjan
AF	Kabul
AF	Kandahar
AF	Kapisa
AF	Khowst
AF	Kunar
AF	Kunduz
AF	Laghman
AF	Logar
AF	Maidan Wardak Province
AF	Nangarhar
AF	Nimroz
AF	Nuristan
AF	Oruzgan
AF	Paktia
AF	Paktika
AF	Panjshir
AF	Parwan
AF	Samangan
AF	Sar-e Pol Province
AF	Takhar
AF	Zabul
AG	Barbuda
AG	Redonda
AG	Saint George Parish
AG	Saint John Parish
AG	Saint Mary Parish
AG	Saint Paul Parish
AG	Saint Peter Parish
AG	Saint Philip Parish
AI	Blowing Point
AI	East End
AI	George Hill
AI	Island Harbour
AI	North Hill
AI	North Side
AI	Sandy Ground
AI	Sandy Hill
AI	South Hill
AI	Stoney Ground
AI	The Farrington
AI	The Quarter
AI	The Valley
AI	West End
AL	Berat County
AL	Dibër County	Diber County
AL	Durrës County	Durres County
AL	Elbasan County
AL	Fier County
AL	Gjirokastër County	Gjirokaster County
AL	Korçë County	Korce County
AL	Kukës County	Kukes County
AL	Lezhë County	Lezhe County
AL	Shkodër County	Shkoder County
AL	Tirana
AL	Vlorë County	Vlore County
AM	Aragatsotn
AM	Ararat
AM	Armavir
AM	Gegharkunik
AM	Kotayk
AM	Lori
AM	Shirak
AM	Syunik
AM	Tavush
AM	Vayots Dzor
AM	Yerevan
AO	Bengo
AO	Benguela
AO	Bíe	Bie
AO	Cabinda
AO	Cuando Province
AO	Cuanza Norte
AO	Cubango
AO	Cunene
AO	Huambo
AO	Huíla	Huila
AO	Icolo e Bengo Province
AO	Kwanza Sul
AO	Luanda
AO	Luanda Norte
AO	Lunda Sul
AO	Malanje
AO	Moxico
AO	Moxico Leste Province
AO	Namibe
AO	Uíge	Uige
AO	Zaire
AR	Buenos Aires
AR	Buenos Aires F.D.
AR	Catamarca
AR	Chaco
AR	Chubut
AR	Cordoba
AR	Corrientes
AR	Entre Rios
AR	Formosa
AR	Jujuy
AR	La Pampa
AR	La Rioja
AR	Mendoza
AR	Misiones
AR	Neuquen
AR	Rio Negro
AR	Salta
AR	San Juan
AR	San Luis
AR	Santa Cruz
AR	Santa Fe
AR	Santiago del Estero
AR	Tierra del Fuego
AR	Tucuman
AS	Eastern District
AS	Manu'a
AS	Rose Island
AS	Swains Island
AS	Western District
AT	Burgenland
AT	Carinthia
AT	Lower Austria
AT	Salzburg
AT	Styria
AT	Tyrol
AT	Upper Austria
AT	Vienna
AT	Vorarlberg
AU	Australian Capital Territory
AU	New South Wales
AU	Northern Territory
AU	Queensland
AU	South Australia
AU	Tasmania
AU	Victoria
AU	Western Australia
AX	Mariehamn
AX	Ålands landsbygd	Alands landsbygd
AX	Ålands skärgård	Alands skaergard
AZ	Abşeron	Abseron
AZ	Agsu District
AZ	Astara
AZ	Ağcabǝdi	Aghjabadi Rayon
AZ	Ağdam	Agdam
AZ	Ağdaş	Agdas
AZ	Ağstafa	Agstafa
AZ	Baki
AZ	Balakan District
AZ	Barda
AZ	Beyləqan	Beylaqan
AZ	Bilasuvar District
AZ	Daşkǝsǝn	Dashkasan Rayon
AZ	Fuzuli District
AZ	Gadabay District
AZ	Goranboy District
AZ	Goygol Rayon
AZ	Göyçay	Goeycay
AZ	Gǝncǝ	Ganja City
AZ	Hacıqabul	Haciqabul
AZ	Ismayilli District
AZ	Jabrayil
AZ	Jalilabad
AZ	Kalbajar
AZ	Khojaly
AZ	Khojavend
AZ	Kurdamir District
AZ	Lachin Rayon
AZ	Lankaran Sahari
AZ	Lerik District
AZ	Lənkəran	Lankaran
AZ	Masally
AZ	Mingacevir City
AZ	Naftalan
AZ	Nakhchivan
AZ	Neftçala	Neftcala
AZ	Oğuz	Oguz
AZ	Qabala District
AZ	Qax
AZ	Qazax
AZ	Qobustan
AZ	Quba
AZ	Qubadlı	Qubadli
AZ	Qusar District
AZ	Saatlı	Saatli
AZ	Sabirabad District
AZ	Salyan District
AZ	Samux
AZ	Shabran
AZ	Shaki
AZ	Shaki City
AZ	Shirvan
AZ	Shusha
AZ	Shusha City
AZ	Siyǝzǝn	Siazan Rayon
AZ	Sumqayit
AZ	Tartar District
AZ	Tovuz District
AZ	Ucar
AZ	Xankǝndi	Xankandi Sahari
AZ	Xaçmaz	Xacmaz
AZ	Xızı	Xizi
AZ	Yardimli District
AZ	Yevlax
AZ	Yevlax City
AZ	Zangilan District
AZ	Zaqatala District
AZ	Zardab
AZ	İmişli	Imisli
AZ	Şamaxı	Samaxi
AZ	Şǝmkir	Shamkir Rayon
BA	Brčko	Brcko
BA	Federation of B&H
BA	Srpska
BB	Christ Church
BB	Saint Andrew
BB	Saint George
BB	Saint James
BB	Saint John
BB	Saint Joseph
BB	Saint Lucy
BB	Saint Michael
BB	Saint Peter
BB	Saint Philip
BB	Saint Thomas
BD	Barisal Division
BD	Chittagong
BD	Dhaka Division
BD	Khulna Division
BD	Mymensingh Division
BD	Rajshahi Division
BD	Rangpur Division
BD	Sylhet Division
BE	Brussels Capital
BE	Flanders
BE	Wallonia
BF	Boucle du Mouhoun
BF	Cascades Region
BF	Centre
BF	Centre-Est
BF	Centre-Nord
BF	Centre-Ouest
BF	Centre-Sud
BF	Est
BF	Hauts-Bassins
BF	Nord
BF	Plateau-Central
BF	Sahel
BF	Sud-Ouest
BG	Blagoevgrad
BG	Burgas
BG	Dobrich
BG	Gabrovo
BG	Haskovo
BG	Kardzhali
BG	Kyustendil
BG	Lovech
BG	Montana
BG	Pazardzhik
BG	Pernik
BG	Pleven
BG	Plovdiv
BG	Razgrad
BG	Ruse
BG	Shumen
BG	Silistra
BG	Sliven
BG	Smolyan
BG	Sofia
BG	Sofia-Capital
BG	Stara Zagora
BG	Targovishte
BG	Varna
BG	Veliko Tarnovo
BG	Vidin
BG	Vratsa
BG	Yambol
BH	Manama
BH	Muharraq
BH	Northern
BH	Southern Governorate
BI	Bubanza
BI	Bujumbura Mairie
BI	Bujumbura Rural
BI	Bururi
BI	Cankuzo
BI	Cibitoke
BI	Gitega
BI	Kayanza
BI	Kirundo
BI	Makamba
BI	Muramvya
BI	Muyinga
BI	Ngozi
BI	Rumonge
BI	Rutana
BI	Ruyigi
BJ	Alibori
BJ	Atakora
BJ	Atlantique
BJ	Borgou
BJ	Collines
BJ	Donga
BJ	Kouffo
BJ	Littoral
BJ	Mono
BJ	Ouémé	Oueme
BJ	Plateau
BJ	Zou
BM	Devonshire
BM	Hamilton
BM	Hamilton city
BM	Paget
BM	Pembroke
BM	Saint George
BM	Saint Georgeʼs	Saint George's Parish
BM	Sandys
BM	Smithʼs	Smith's Parish
BM	Southampton
BM	Warwick
BN	Belait
BN	Brunei-Muara District
BN	Temburong
BN	Tutong
BO	Beni Department
BO	Chuquisaca Department
BO	Cochabamba
BO	La Paz Department
BO	Oruro
BO	Pando
BO	Potosí Department	Potosi Department
BO	Santa Cruz Department
BO	Tarija Department
BQ	Bonaire
BQ	Saba
BQ	Sint Eustatius
BR	Acre
BR	Alagoas
BR	Amapá	Amapa
BR	Amazonas
BR	Bahia
BR	Ceará	Ceara
BR	Espírito Santo	Espirito Santo
BR	Federal District
BR	Goiás	Goias
BR	Maranhão	Maranhao
BR	Mato Grosso
BR	Mato Grosso do Sul
BR	Minas Gerais
BR	Paraná	Parana
BR	Paraíba	Paraiba
BR	Pará	Para
BR	Pernambuco
BR	Piauí	Piaui
BR	Rio Grande do Norte
BR	Rio Grande do Sul
BR	Rio de Janeiro
BR	Rondônia	Rondonia
BR	Roraima
BR	Santa Catarina
BR	Sergipe
BR	São Paulo	Sao Paulo
BR	Tocantins
BS	Acklins
BS	Berry Islands
BS	Bimini
BS	Black Point
BS	Cat Island
BS	Central Abaco
BS	Central Andros
BS	Central Eleuthera
BS	Crooked Island and Long Cay
BS	East Grand Bahama
BS	Exuma
BS	Freeport
BS	Grand Cay
BS	Harbour Island
BS	Hope Town
BS	Inagua
BS	Long Island
BS	Mangrove Cay
BS	Mayaguana
BS	Moore’s Island	Moore's Island
BS	New Providence
BS	North Abaco
BS	North Andros
BS	North Eleuthera
BS	Ragged Island
BS	Rum Cay
BS	San Salvador
BS	South Abaco
BS	South Andros
BS	South Eleuthera
BS	Spanish Wells
BS	West Grand Bahama
BT	Bumthang District
BT	Chukha
BT	Dagana
BT	Gasa
BT	Haa
BT	Lhuntse
BT	Mongar
BT	Paro
BT	Pemagatshel
BT	Punakha
BT	Samdrup Jongkhar
BT	Samtse District
BT	Sarpang District
BT	Thimphu District
BT	Tongsa
BT	Trashi Yangste
BT	Trashigang District
BT	Tsirang District
BT	Wangdi Phodrang
BT	Zhemgang District
BW	Central
BW	Chobe
BW	City of Francistown
BW	Gaborone
BW	Ghanzi
BW	Jwaneng
BW	Kgalagadi
BW	Kgatleng
BW	Kweneng
BW	Lobatse
BW	Ngwaketsi
BW	North-East
BW	North-West
BW	Selibe Phikwe
BW	South-East
BW	Sowa Town
BY	Brest
BY	Grodnenskaya
BY	Homyel’ Voblasc’	Homyel' Voblasc'
BY	Minsk
BY	Minsk City
BY	Mogilev
BY	Vitebsk
BZ	Belize District
BZ	Cayo District
BZ	Corozal District
BZ	Orange Walk District
BZ	Southern District
BZ	Toledo District
CA	Alberta
CA	British Columbia
CA	Manitoba
CA	New Brunswick
CA	Newfoundland and Labrador
CA	Northwest Territories
CA	Nova Scotia
CA	Nunavut
CA	Ontario
CA	Prince Edward Island
CA	Quebec
CA	Saskatchewan
CA	Yukon
CD	Bas-Congo
CD	Bas-Uele
CD	East Kasai
CD	Haut-Katanga
CD	Haut-Lomami
CD	Haut-Uele
CD	Ituri
CD	Kasai
CD	Kasai-Central
CD	Kinshasa
CD	Kwango
CD	Kwilu
CD	Lomami
CD	Lualaba
CD	Mai-Ndombe
CD	Maniema
CD	Mongala
CD	Nord-Ubangi
CD	North Kivu
CD	Sankuru
CD	South Kivu
CD	Sud-Ubangi
CD	Tanganyika
CD	Tshopo
CD	Tshuapa
CD	Équateur	Equateur
CF	Bamingui-Bangoran
CF	Bangui
CF	Basse-Kotto
CF	Haut-Mbomou
CF	Haute-Kotto
CF	Kémo	Kemo
CF	Lim-Pendé	Lim-Pende
CF	Lobaye
CF	Mambéré	Mambere
CF	Mambéré-Kadéï	Mambere-Kadei
CF	Mbomou
CF	Nana-Grébizi	Nana-Grebizi
CF	Nana-Mambéré	Nana-Mambere
CF	Ombella-M'Poko
CF	Ouaka
CF	Ouham
CF	Ouham-Fafa
CF	Ouham-Pendé	Ouham-Pende
CF	Sangha-Mbaéré	Sangha-Mbaere
CF	Vakaga
CG	Bouenza
CG	Brazzaville
CG	Cuvette
CG	Cuvette-Ouest
CG	Kouilou
CG	Likouala
CG	Lékoumou	Lekoumou
CG	Niari
CG	Plateaux
CG	Pointe-Noire
CG	Pool
CG	Sangha
CH	Aargau
CH	Appenzell Ausserrhoden
CH	Appenzell Innerrhoden
CH	Basel-City
CH	Basel-Landschaft
CH	Bern
CH	Fribourg
CH	Geneva
CH	Glarus
CH	Grisons
CH	Jura
CH	Lucerne
CH	Neuchâtel	Neuchatel
CH	Nidwalden
CH	Obwalden
CH	Saint Gallen
CH	Schaffhausen
CH	Schwyz
CH	Solothurn
CH	Thurgau
CH	Ticino
CH	Uri
CH	Valais
CH	Vaud
CH	Zug
CH	Zurich
CI	Abidjan Autonomous District
CI	Bas-Sassandra District
CI	Comoé District	Comoe District
CI	Denguélé District	Denguele District
CI	Goh-Djiboua
CI	Lacs District
CI	Lagunes District
CI	Montagnes
CI	Sassandra-Marahoue
CI	Savanes District
CI	Vallée du Bandama District	Vallee du Bandama District
CI	Woroba
CI	Yamoussoukro
CI	Zanzan District
CK	Aitutaki
CK	Atiu
CK	Ma'uke
CK	Mangaia
CK	Manihiki
CK	Mitiaro
CK	Palmerston
CK	Penrhyn
CK	Pukapuka
CK	Rakahanga
CK	Rarotonga
CL	Antofagasta
CL	Araucania
CL	Arica y Parinacota Region
CL	Atacama
CL	Aysén	Aysen
CL	Biobio
CL	Coquimbo Region
CL	Los Lagos Region
CL	Los Ríos Region	Los Rios Region
CL	Maule Region
CL	O'Higgins Region
CL	Region of Magallanes
CL	Santiago Metropolitan
CL	Tarapacá	Tarapaca
CL	Valparaiso
CL	Ñuble	Nuble
CM	Adamaoua
CM	Centre
CM	East
CM	Far North
CM	Littoral
CM	North
CM	North-West
CM	South
CM	South-West
CM	West
CN	Anhui
CN	Beijing
CN	Chongqing
CN	Fujian
CN	Gansu
CN	Guangdong
CN	Guangxi
CN	Guizhou
CN	Hainan
CN	Hebei
CN	Heilongjiang
CN	Henan
CN	Hubei
CN	Hunan
CN	Inner Mongolia
CN	Jiangsu
CN	Jiangxi
CN	Jilin
CN	Liaoning
CN	Ningxia
CN	Qinghai
CN	Shaanxi
CN	Shandong
CN	Shanghai
CN	Shanxi
CN	Sichuan
CN	Tianjin
CN	Tibet
CN	Xinjiang
CN	Yunnan
CN	Zhejiang
CO	Amazonas Department
CO	Antioquia
CO	Arauca Department
CO	Atlántico	Atlantico
CO	Bogota D.C.
CO	Bolívar	Bolivar
CO	Boyacá	Boyaca
CO	Caldas Department
CO	Caquetá	Caqueta
CO	Casanare Department
CO	Cauca Department
CO	Cesar Department
CO	Chocó	Choco
CO	Cundinamarca
CO	Córdoba	Cordoba
CO	Guainía Department	Guainia Department
CO	Guaviare Department
CO	Huila Department
CO	La Guajira Department
CO	Magdalena Department
CO	Meta Department
CO	Nariño	Narino
CO	Norte de Santander Department
CO	Putumayo Department
CO	Quindío Department	Quindio Department
CO	Risaralda Department
CO	San Andres y Providencia
CO	Santander Department
CO	Sucre Department
CO	Tolima Department
CO	Valle del Cauca Department
CO	Vaupés	Vaupes
CO	Vichada Department
CR	Alajuela Province
CR	Cartago Province
CR	Guanacaste Province
CR	Heredia Province
CR	Limón Province	Limon Province
CR	Puntarenas Province
CR	San José	San Jose
CU	Artemisa
CU	Camagüey	Camaguey
CU	Ciego de Ávila Province	Ciego de Avila Province
CU	Cienfuegos Province
CU	Granma Province
CU	Guantánamo Province	Guantanamo Province
CU	Havana
CU	Holguín Province	Holguin Province
CU	Isla de la Juventud
CU	Las Tunas Province
CU	Matanzas Province
CU	Mayabeque
CU	Pinar del Río	Pinar del Rio
CU	Sancti Spíritus Province	Sancti Spiritus Province
CU	Santiago de Cuba Province
CU	Villa Clara Province
CV	Boa Vista
CV	Brava
CV	Maio
CV	Mosteiros
CV	Paul
CV	Porto Novo
CV	Praia
CV	Ribeira Brava
CV	Ribeira Grande
CV	Ribeira Grande de Santiago
CV	Sal
CV	Santa Catarina
CV	Santa Catarina do Fogo
CV	Santa Cruz
CV	São Domingos	Sao Domingos
CV	São Filipe	Sao Filipe
CV	São Lourenço dos Órgãos	Sao Lourenco dos Orgaos
CV	São Miguel	Sao Miguel
CV	São Salvador do Mundo	Sao Salvador do Mundo
CV	São Vicente	Sao Vicente
CV	Tarrafal
CV	Tarrafal de São Nicolau	Tarrafal de Sao Nicolau
CY	Ammochostos
CY	Keryneia
CY	Larnaka
CY	Limassol
CY	Nicosia
CY	Pafos
CZ	Carlsbad Region
CZ	Central Bohemia
CZ	Hradec Králové Region	Hradec Kralove Region
CZ	Liberec Region
CZ	Moravian-Silesian Region
CZ	Olomouc Region
CZ	Pardubice Region
CZ	Plzeň Region	Plzen Region
CZ	Prague
CZ	South Bohemian Region
CZ	South Moravian
CZ	Vysocina
CZ	Zlín	Zlin
CZ	Ústí nad Labem Region	Usti nad Labem Region
DE	Baden-Wurttemberg
DE	Bavaria
DE	Brandenburg
DE	Bremen
DE	Hamburg
DE	Hesse
DE	Lower Saxony
DE	Mecklenburg-Vorpommern
DE	North Rhine-Westphalia
DE	Rheinland-Pfalz
DE	Saarland
DE	Saxony
DE	Saxony-Anhalt
DE	Schleswig-Holstein
DE	State of Berlin
DE	Thuringia
DJ	Ali Sabieh
DJ	Arta
DJ	Dikhil
DJ	Djibouti
DJ	Obock
DJ	Tadjourah
DK	Capital Region
DK	Central Jutland
DK	North Denmark
DK	South Denmark
DK	Zealand
DM	Saint Andrew Parish
DM	Saint David Parish
DM	Saint George Parish
DM	Saint John Parish
DM	Saint Joseph Parish
DM	Saint Luke Parish
DM	Saint Mark Parish
DM	Saint Patrick Parish
DM	Saint Paul Parish
DM	Saint Peter Parish
DO	Azua Province
DO	Baoruco Province
DO	Barahona Province
DO	Dajabón	Dajabon
DO	Duarte Province
DO	El Seíbo	El Seibo
DO	Elías Piña	Elias Pina
DO	Espaillat Province
DO	Hato Mayor Province
DO	Hermanas Mirabal
DO	Independencia
DO	La Altagracia Province
DO	La Romana
DO	La Vega
DO	María Trinidad Sánchez	Maria Trinidad Sanchez
DO	Monseñor Nouel	Monsenor Nouel
DO	Monte Cristi Province
DO	Monte Plata Province
DO	Nacional
DO	Pedernales Province
DO	Peravia
DO	Puerto Plata
DO	Samaná	Samana
DO	San Cristóbal	San Cristobal
DO	San José de Ocoa	San Jose de Ocoa
DO	San Juan Province
DO	San Pedro de Macorís	San Pedro de Macoris
DO	Santiago Province
DO	Santiago Rodríguez	Santiago Rodriguez
DO	Santo Domingo Province
DO	Sánchez Ramírez	Sanchez Ramirez
DO	Valverde Province
DZ	Adrar
DZ	Algiers
DZ	Annaba
DZ	Aïn Defla	Ain Defla
DZ	Aïn Témouchent	Ain Temouchent
DZ	Batna
DZ	Beni Abbes
DZ	Biskra
DZ	Blida
DZ	Bordj Badji Mokhtar
DZ	Bordj Bou Arréridj	Bordj Bou Arreridj
DZ	Bouira
DZ	Boumerdes
DZ	Béchar	Bechar
DZ	Béjaïa	Bejaia
DZ	Chlef
DZ	Constantine
DZ	Djanet
DZ	Djelfa
DZ	El Bayadh
DZ	El Menia
DZ	El Mghair
DZ	El Oued
DZ	El Tarf
DZ	Ghardaia
DZ	Guelma
DZ	Illizi
DZ	In Guezzam
DZ	In Salah
DZ	Jijel
DZ	Khenchela
DZ	Laghouat
DZ	M'Sila
DZ	Mascara
DZ	Medea
DZ	Mila
DZ	Mostaganem
DZ	Naama
DZ	Oran
DZ	Ouargla
DZ	Ouled Djellal
DZ	Oum el Bouaghi
DZ	Relizane
DZ	Saida
DZ	Sidi Bel Abbès	Sidi Bel Abbes
DZ	Skikda
DZ	Souk Ahras
DZ	Sétif	Setif
DZ	Tamanrasset
DZ	Tiaret
DZ	Timimoun
DZ	Tindouf
DZ	Tipaza
DZ	Tissemsilt
DZ	Tizi Ouzou
DZ	Tlemcen
DZ	Touggourt
DZ	Tébessa	Tebessa
EC	Azuay
EC	Bolívar	Bolivar
EC	Canar
EC	Carchi
EC	Chimborazo Province
EC	Cotopaxi
EC	El Oro
EC	Esmeraldas
EC	Galápagos	Galapagos
EC	Guayas
EC	Imbabura
EC	Loja
EC	Los Ríos	Los Rios
EC	Manabí	Manabi
EC	Morona-Santiago Province
EC	Napo
EC	Orellana Province
EC	Pastaza Province
EC	Pichincha
EC	Santa Elena
EC	Santo Domingo de los Tsáchilas	Santo Domingo de los Tsachilas
EC	Sucumbíos	Sucumbios
EC	Tungurahua Province
EC	Zamora Chinchipe
EE	Harjumaa
EE	Hiiumaa
EE	Ida-Virumaa
EE	Järvamaa	Jaervamaa
EE	Jõgevamaa	Jogevamaa
EE	Lääne	Laeaene
EE	Lääne-Virumaa	Laeaene-Virumaa
EE	Pärnumaa	Paernumaa
EE	Põlvamaa	Polvamaa
EE	Raplamaa
EE	Saare
EE	Tartu
EE	Valgamaa
EE	Viljandimaa
EE	Võrumaa	Vorumaa
EG	Alexandria
EG	Aswan
EG	Asyut
EG	Beheira
EG	Beni Suweif
EG	Cairo
EG	Dakahlia
EG	Damietta
EG	Faiyum
EG	Gharbia
EG	Giza
EG	Ismailia
EG	Kafr el-Sheikh
EG	Luxor
EG	Matruh
EG	Minya
EG	Monufia
EG	New Valley
EG	North Sinai
EG	Port Said
EG	Qalyubia
EG	Qena
EG	Red Sea
EG	Sharqia
EG	Sohag
EG	South Sinai
EG	Suez
ER	Anseba
ER	Debub
ER	Gash-Barka
ER	Maekel
ER	Northern Red Sea
ER	Southern Red Sea
ES	Andalusia
ES	Aragon
ES	Asturias
ES	Balearic Islands
ES	Basque Country
ES	Canary Islands
ES	Cantabria
ES	Castille and León	Castille and Leon
ES	Castille-La Mancha
ES	Catalonia
ES	Ceuta
ES	Extremadura
ES	Galicia
ES	La Rioja
ES	Madrid
ES	Melilla
ES	Murcia
ES	Navarre
ES	Valencia
ET	Addis Ababa
ET	Amhara
ET	Bīnshangul Gumuz	Binshangul Gumuz
ET	Central Ethiopia Regional State
ET	Dire Dawa
ET	Gambela
ET	Harari
ET	Oromiya
ET	Sidama Region
ET	Somali
ET	South Ethiopia Regional State
ET	South West Ethiopia Peoples' Region
ET	Tigray
ET	Āfar	Afar
FI	Central Finland
FI	Central Ostrobothnia
FI	Kainuu
FI	Kanta-Häme	Kanta-Haeme
FI	Kymenlaakso
FI	Lapland
FI	North Karelia
FI	North Ostrobothnia
FI	North Savo
FI	Ostrobothnia
FI	Paijat-Hame
FI	Pirkanmaa
FI	Satakunta
FI	South Karelia
FI	South Ostrobothnia
FI	South Savo
FI	Southwest Finland
FI	Uusimaa
FJ	Central
FJ	Eastern
FJ	Northern
FJ	Rotuma
FJ	Western
FM	Chuuk
FM	Kosrae
FM	Pohnpei State
FM	Yap State
FO	Eysturoy
FO	Norðoyar	Nordoyar
FO	Sandoy
FO	Streymoy
FO	Suðuroy	Suduroy
FO	Vágar	Vagar
FR	Auvergne-Rhône-Alpes	Auvergne-Rhone-Alpes
FR	Bourgogne-Franche-Comté	Bourgogne-Franche-Comte
FR	Brittany
FR	Centre-Val de Loire
FR	Corsica
FR	Grand Est
FR	Hauts-de-France
FR	New Aquitaine
FR	Normandy
FR	Occitanie
FR	Pays de la Loire
FR	Provence-Alpes-Côte d'Azur	Provence-Alpes-Cote d'Azur
FR	Île-de-France	Ile-de-France
GA	Estuaire
GA	Haut-Ogooué	Haut-Ogooue
GA	Moyen-Ogooué	Moyen-Ogooue
GA	Ngouni
GA	Nyanga
GA	Ogooué-Ivindo	Ogooue-Ivindo
GA	Ogooué-Lolo	Ogooue-Lolo
GA	Ogooué-Maritime	Ogooue-Maritime
GA	Woleu-Ntem
GB	England
GB	Northern Ireland
GB	Scotland
GB	Wales
GD	Carriacou and Petite Martinique
GD	Saint Andrew Parish
GD	Saint David Parish
GD	Saint George Parish
GD	Saint John Parish
GD	Saint Mark Parish
GD	Saint Patrick Parish
GE	Abkhazia
GE	Adjara
GE	Guria
GE	Imereti
GE	Kakheti
GE	Kvemo Kartli
GE	Mtskheta-Mtianeti
GE	Racha-Lechkhumi and Kvemo Svaneti
GE	Samegrelo and Zemo Svaneti
GE	Samtskhe-Javakheti
GE	Shida Kartli
GE	Tbilisi
GF	Guyane
GG	Alderney
GG	Castel
GG	Forest
GG	Saint Andrew
GG	Saint Saviour
GG	St Martin
GG	St Peter Port
GG	St Pierre du Bois
GG	St Sampson
GG	Torteval
GG	Vale
GH	Ahafo
GH	Ashanti
GH	Bono
GH	Bono East
GH	Central
GH	Eastern
GH	Greater Accra
GH	North East
GH	Northern
GH	Oti
GH	Savannah
GH	Upper East
GH	Upper West
GH	Volta
GH	Western
GH	Western North
GL	Avannaata
GL	Kujalleq
GL	Qeqertalik
GL	Qeqqata
GL	Sermersooq
GM	Banjul
GM	Central River
GM	Lower River
GM	North Bank
GM	Upper River
GM	Western
GN	Boké Region	Boke Region
GN	Conakry
GN	Faranah
GN	Kankan Region
GN	Kindia
GN	Labé Region	Labe Region
GN	Mamou Region
GN	Nzérékoré Region	Nzerekore Region
GP	Guadeloupe
GQ	Annobon
GQ	Bioko Norte
GQ	Bioko Sur
GQ	Centro Sur
GQ	Djibloho
GQ	Kié-Ntem	Kie-Ntem
GQ	Litoral
GQ	Wele-Nzas
GR	Attica
GR	Central Greece
GR	Central Macedonia
GR	Crete
GR	East Macedonia and Thrace
GR	Epirus
GR	Ionian Islands
GR	Mount Athos
GR	North Aegean
GR	Peloponnese
GR	South Aegean
GR	Thessaly
GR	West Greece
GR	West Macedonia
GT	Alta Verapaz
GT	Baja Verapaz
GT	Chimaltenango
GT	Chiquimula
GT	El Progreso
GT	Escuintla
GT	Guatemala
GT	Huehuetenango
GT	Izabal Department
GT	Jalapa
GT	Jutiapa
GT	Petén	Peten
GT	Quetzaltenango
GT	Quiché	Quiche
GT	Retalhuleu
GT	Sacatepéquez	Sacatepequez
GT	San Marcos
GT	Santa Rosa Department
GT	Sololá	Solola
GT	Suchitepeque
GT	Totonicapán	Totonicapan
GT	Zacapa
GU	Agana Heights
GU	Agat
GU	Asan
GU	Barrigada
GU	Chalan Pago-Ordot
GU	Dededo
GU	Hagatna
GU	Inarajan
GU	Mangilao
GU	Merizo
GU	Mongmong-Toto-Maite
GU	Piti
GU	Santa Rita
GU	Sinajana
GU	Talofofo
GU	Tamuning
GU	Umatac
GU	Yigo
GU	Yona
GW	Bafatá	Bafata
GW	Biombo
GW	Bissau
GW	Bolama
GW	Cacheu
GW	Gabú	Gabu
GW	Oio
GW	Quinara
GW	Tombali
GY	Barima-Waini
GY	Cuyuni-Mazaruni
GY	Demerara-Mahaica
GY	East Berbice-Corentyne
GY	Essequibo Islands-West Demerara
GY	Mahaica-Berbice
GY	Pomeroon-Supenaam
GY	Potaro-Siparuni
GY	Upper Demerara-Berbice
GY	Upper Takutu-Upper Essequibo
HK	Central and Western
HK	Eastern District
HK	Islands
HK	Kowloon City
HK	Kwai Tsing District
HK	Kwun Tong District
HK	North District
HK	Sai Kung District
HK	Sha Tin
HK	Sham Shui Po District
HK	Southern District
HK	Tai Po
HK	Tsuen Wan
HK	Tuen Mun
HK	Wan Chai
HK	Wong Tai Sin District
HK	Yau Tsim Mong District
HK	Yuen Long
HN	Atlántida Department	Atlantida Department
HN	Bay Islands
HN	Choluteca Department
HN	Colón Department	Colon Department
HN	Comayagua Department
HN	Copán Department	Copan Department
HN	Cortés Department	Cortes Department
HN	El Paraíso Department	El Paraiso Department
HN	Francisco Morazán Department	Francisco Morazan Department
HN	Gracias a Dios Department
HN	Intibucá Department	Intibuca Department
HN	La Paz Department
HN	Lempira Department
HN	Ocotepeque Department
HN	Olancho Department
HN	Santa Bárbara Department	Santa Barbara Department
HN	Valle Department
HN	Yoro Department
HR	Bjelovar-Bilogora
HR	Brod-Posavina
HR	County of Osijek-Baranja
HR	Dubrovnik-Neretva
HR	Istria
HR	Karlovac
HR	Koprivnica-Križevci	Koprivnica-Krizevci
HR	Krapina-Zagorje
HR	Lika-Senj
HR	Međimurje	Megimurje
HR	Požega-Slavonia	Pozega-Slavonia
HR	Primorje-Gorski Kotar
HR	Sisak-Moslavina
HR	Split-Dalmatia
HR	Varaždin	Varazdin
HR	Virovitica-Podravina
HR	Vukovar-Srijem
HR	Zadar
HR	Zagreb
HR	Zagreb County
HR	Šibenik-Knin	Sibenik-Knin
HT	Artibonite
HT	Centre
HT	Grand'Anse
HT	Nippes
HT	Nord
HT	Nord-Est
HT	Nord-Ouest
HT	Ouest
HT	Sud
HT	Sud-Est
HU	Baranya
HU	Bekes County
HU	Borsod-Abaúj-Zemplén	Borsod-Abauj-Zemplen
HU	Budapest
HU	Bács-Kiskun	Bacs-Kiskun
HU	Csongrád	Csongrad
HU	Fejér	Fejer
HU	Győr-Moson-Sopron	Gyor-Moson-Sopron
HU	Hajdú-Bihar	Hajdu-Bihar
HU	Heves County
HU	Jász-Nagykun-Szolnok	Jasz-Nagykun-Szolnok
HU	Komárom-Esztergom	Komarom-Esztergom
HU	Nógrád	Nograd
HU	Pest County
HU	Somogy County
HU	Szabolcs-Szatmár-Bereg	Szabolcs-Szatmar-Bereg
HU	Tolna County
HU	Vas County
HU	Veszprém	Veszprem
HU	Zala County
ID	Aceh
ID	Bali
ID	Bangka–Belitung Islands	Bangka-Belitung Islands
ID	Banten
ID	Bengkulu
ID	Central Java
ID	Central Kalimantan
ID	Central Papua
ID	Central Sulawesi
ID	East Java
ID	East Kalimantan
ID	East Nusa Tenggara
ID	Gorontalo
ID	Highland Papua
ID	Jakarta
ID	Jambi
ID	Lampung
ID	Maluku
ID	North Kalimantan
ID	North Maluku
ID	North Sulawesi
ID	North Sumatra
ID	Papua
ID	Riau
ID	Riau Islands
ID	South Kalimantan
ID	South Papua
ID	South Sulawesi
ID	South Sumatra
ID	Southeast Sulawesi
ID	Southwest Papua
ID	West Java
ID	West Kalimantan
ID	West Nusa Tenggara
ID	West Papua
ID	West Sulawesi
ID	West Sumatra
ID	Yogyakarta
IE	Connacht
IE	Leinster
IE	Munster
IE	Ulster
IL	Central District
IL	Haifa
IL	Jerusalem
IL	Judea and Samaria Area
IL	Northern District
IL	Southern District
IL	Tel Aviv
IM	Andreas
IM	Arbory
IM	Ballaugh
IM	Braddan
IM	Bride
IM	Castletown
IM	Douglas
IM	German
IM	Jurby
IM	Laxey
IM	Lezayre
IM	Lonan
IM	Malew
IM	Marown
IM	Maughold
IM	Michael
IM	Onchan
IM	Patrick
IM	Peel
IM	Port Erin
IM	Port St Mary
IM	Ramsey
IM	Rushen
IM	Santon
IN	Andaman and Nicobar
IN	Andhra Pradesh
IN	Arunachal Pradesh
IN	Assam
IN	Bihar
IN	Chandigarh
IN	Chhattisgarh
IN	Dadra and Nagar Haveli and Daman and Diu
IN	Delhi
IN	Goa
IN	Gujarat
IN	Haryana
IN	Himachal Pradesh
IN	Jammu and Kashmir
IN	Jharkhand
IN	Karnataka
IN	Kerala
IN	Ladakh
IN	Lakshadweep
IN	Madhya Pradesh
IN	Maharashtra
IN	Manipur
IN	Meghalaya
IN	Mizoram
IN	Nagaland
IN	Odisha
IN	Puducherry
IN	Punjab
IN	Rajasthan
IN	Sikkim
IN	Tamil Nadu
IN	Telangana
IN	Tripura
IN	Uttar Pradesh
IN	Uttarakhand
IN	West Bengal
IQ	Al-Qadisiyah
IQ	Anbar
IQ	Babil
IQ	Baghdad
IQ	Basra
IQ	Dhi Qar
IQ	Diyala
IQ	Duhok
IQ	Erbil
IQ	Halabja
IQ	Karbala
IQ	Kirkuk
IQ	Maysan
IQ	Muthanna
IQ	Najaf
IQ	Nineveh
IQ	Salah ad Din
IQ	Sulaymaniyah
IQ	Wasit
IR	Alborz Province
IR	Ardabil Province
IR	Bushehr
IR	Chaharmahal and Bakhtiari
IR	East Azerbaijan
IR	Fars
IR	Gilan Province
IR	Golestan
IR	Hamadan Province
IR	Hormozgan
IR	Ilam Province
IR	Isfahan
IR	Kerman
IR	Kermanshah Province
IR	Khuzestan
IR	Kohgiluyeh and Boyer-Ahmad
IR	Kurdistan Province
IR	Lorestan Province
IR	Markazi
IR	Māzandarān	Mazandaran
IR	North Khorasan
IR	Qazvin Province
IR	Qom Province
IR	Razavi Khorasan
IR	Semnan
IR	Sistan and Baluchestan
IR	South Khorasan Province
IR	Tehran
IR	West Azerbaijan
IR	Yazd Province
IR	Zanjan
IS	Capital Region
IS	East
IS	Northeast
IS	Northwest
IS	South
IS	Southern Peninsula
IS	West
IS	Westfjords
IT	Abruzzo
IT	Aosta Valley
IT	Apulia
IT	Basilicate
IT	Calabria
IT	Campania
IT	Emilia-Romagna
IT	Friuli Venezia Giulia
IT	Lazio
IT	Liguria
IT	Lombardy
IT	Molise
IT	Piedmont
IT	Sardinia
IT	Sicily
IT	The Marches
IT	Trentino-Alto Adige
IT	Tuscany
IT	Umbria
IT	Veneto
JE	Grouville
JE	St Clement
JE	St Helier
JE	St John
JE	St Lawrence
JE	St Martîn	St Martin
JE	St Mary
JE	St Ouen
JE	St Peter
JE	St Saviour
JE	St. Brelade
JE	Trinity
JM	Clarendon
JM	Hanover
JM	Kingston
JM	Manchester
JM	Portland Parish
JM	Saint Andrew Parish
JM	Saint Ann Parish
JM	Saint Catherine Parish
JM	Saint James Parish
JM	Saint Mary Parish
JM	Saint Thomas Parish
JM	St. Elizabeth
JM	Trelawny Parish
JM	Westmoreland
JO	Ajloun
JO	Amman
JO	Aqaba
JO	Balqa
JO	Irbid
JO	Jerash
JO	Karak
JO	Madaba
JO	Mafraq
JO	Ma’an	Ma'an
JO	Tafielah
JO	Zarqa
JP	Aichi
JP	Akita
JP	Aomori
JP	Chiba
JP	Ehime
JP	Fukui
JP	Fukuoka
JP	Fukushima
JP	Gifu
JP	Gunma
JP	Hiroshima
JP	Hokkaido
JP	Hyōgo	Hyogo
JP	Ibaraki
JP	Ishikawa
JP	Iwate
JP	Kagawa
JP	Kagoshima
JP	Kanagawa
JP	Kochi
JP	Kumamoto
JP	Kyoto
JP	Mie
JP	Miyagi
JP	Miyazaki
JP	Nagano
JP	Nagasaki
JP	Nara
JP	Niigata
JP	Oita
JP	Okayama
JP	Okinawa
JP	Osaka
JP	Saga
JP	Saitama
JP	Shiga
JP	Shimane
JP	Shizuoka
JP	Tochigi
JP	Tokushima
JP	Tokyo
JP	Tottori
JP	Toyama
JP	Wakayama
JP	Yamagata
JP	Yamaguchi
JP	Yamanashi
KE	Baringo
KE	Bomet County
KE	Bungoma County
KE	Busia County
KE	Elegeyo-Marakwet	Marakwet District
KE	Embu County
KE	Garissa County
KE	Homa Bay County
KE	Isiolo County
KE	Kajiado County
KE	Kakamega County
KE	Kericho County
KE	Kiambu County
KE	Kilifi County
KE	Kirinyaga County
KE	Kisii County
KE	Kisumu County
KE	Kitui County
KE	Kwale County
KE	Laikipia
KE	Lamu
KE	Machakos County
KE	Makueni County
KE	Mandera County
KE	Marsabit County
KE	Meru County
KE	Migori County
KE	Mombasa County
KE	Murang'A
KE	Nairobi County
KE	Nakuru County
KE	Nandi
KE	Narok County
KE	Nyamira county
KE	Nyandarua County
KE	Nyeri County
KE	Samburu County
KE	Siaya County
KE	Taita Taveta
KE	Tana River County
KE	Tharaka - Nithi
KE	Trans Nzoia
KE	Turkana County
KE	Uasin Gishu County
KE	Vihiga County
KE	Wajir County
KE	West Pokot County
KG	Batken
KG	Bishkek
KG	Chuy Region
KG	Issyk-Kul
KG	Jalal-Abad Region
KG	Naryn Region
KG	Osh City
KG	Osh Region
KG	Talas Region
KH	Banteay Meanchey
KH	Battambang
KH	Kampong Cham
KH	Kampong Chhnang
KH	Kampong Speu Province
KH	Kampong Thom
KH	Kampot
KH	Kandal
KH	Kep
KH	Koh Kong
KH	Kratie
KH	Mondolkiri
KH	Pailin
KH	Phnom Penh
KH	Preah Sihanouk
KH	Preah Vihear
KH	Prey Veng
KH	Pursat
KH	Ratanakiri
KH	Siem Reap
KH	Stung Treng
KH	Svay Rieng
KH	Takeo
KH	Tboung Khmum
KH	Ŏtâr Méanchey	Otar Meanchey
KI	Gilbert Islands
KI	Line Islands
KI	Phoenix Islands
KM	Anjouan
KM	Grande Comore
KM	Mohéli	Moheli
KN	Christ Church Nichola Town
KN	Middle Island
KN	Saint Anne Sandy Point
KN	Saint George Basseterre
KN	Saint George Gingerland
KN	Saint James Windwa
KN	Saint John Capesterre
KN	Saint John Figtree
KN	Saint Mary Cayon
KN	Saint Paul Capesterre
KN	Saint Paul Charlestown
KN	Saint Peter Basseterre
KN	Saint Thomas Lowland
KN	Trinity Palmetto Point
KP	Chagang
KP	Kaesong
KP	Kangwŏn-do	Kangwon-do
KP	Nampo
KP	North Hamgyong
KP	North Hwanghae
KP	P'yŏngan-bukto	P'yongan-bukto
KP	Pyongyang
KP	Rason
KP	South Hamgyong
KP	South Hwanghae
KP	South Pyongan
KP	Yanggang-do
KR	Busan
KR	Chungcheongnam-do
KR	Daegu
KR	Daejeon
KR	Gangwon-do
KR	Gwangju
KR	Gyeonggi-do
KR	Gyeongsangbuk-do
KR	Gyeongsangnam-do
KR	Incheon
KR	Jeju-do
KR	Jeollabuk-do
KR	Jeollanam-do
KR	North Chungcheong
KR	Sejong-si
KR	Seoul
KR	Ulsan
KW	Al Asimah
KW	Al Aḩmadī	Al Ahmadi
KW	Al Farwaniyah
KW	Al Jahra Governorate
KW	Hawalli
KW	Mubārak al Kabīr	Mubarak al Kabir
KY	Bodden Town
KY	East End
KY	George Town
KY	North Side
KY	Sister Island
KY	West Bay
KZ	Abai Region
KZ	Aktobe
KZ	Almaty
KZ	Almaty Region
KZ	Aqmola
KZ	Astana
KZ	Atyrau Oblisi
KZ	Baikonur
KZ	East Kazakhstan
KZ	Karaganda
KZ	Kostanay
KZ	Kyzylorda
KZ	Mangystau
KZ	North Kazakhstan
KZ	Pavlodar Region
KZ	Shymkent
KZ	Turkistan
KZ	Ulytau Region
KZ	West Kazakhstan
KZ	Zhambyl
KZ	Zhetysu Region
LA	Attapu
LA	Bokeo
LA	Bolikhamsai
LA	Champasak Province
LA	Houaphan
LA	Khammouane Province
LA	Loungnamtha
LA	Luang Prabang Province
LA	Oudômxai	Oudomxai
LA	Phôngsali	Phongsali
LA	Salavan Province
LA	Savannakhet Province
LA	Vientiane
LA	Vientiane Prefecture
LA	Xaisomboun
LA	Xiagnabouli
LA	Xiangkhoang
LA	Xékong	Xekong
LB	Akkar
LB	Baalbek-Hermel Governorate
LB	Beirut
LB	Bekaa
LB	Mount Lebanon
LB	Nabatieh
LB	North Lebanon
LB	South Governorate
LC	Anse-la-Raye
LC	Canaries
LC	Castries
LC	Choiseul
LC	Dennery
LC	Gros-Islet
LC	Laborie
LC	Micoud
LC	Soufrière	Soufriere
LC	Vieux-Fort
LI	Balzers
LI	Eschen
LI	Gamprin
LI	Mauren
LI	Planken
LI	Ruggell
LI	Schaan
LI	Schellenberg
LI	Triesen
LI	Triesenberg
LI	Vaduz
LK	Central Province
LK	Eastern Province
LK	North Central Province
LK	North Western Province
LK	Northern Province
LK	Sabaragamuwa Province
LK	Southern Province
LK	Uva Province
LK	Western Province
LR	Bomi County
LR	Bong County
LR	Gbarpolu County
LR	Grand Bassa County
LR	Grand Cape Mount County
LR	Grand Gedeh County
LR	Grand Kru County
LR	Lofa County
LR	Margibi County
LR	Maryland County
LR	Montserrado County
LR	Nimba
LR	River Cess County
LR	River Gee County
LR	Sinoe County
LS	Berea
LS	Butha-Buthe
LS	Leribe
LS	Mafeteng District
LS	Maseru District
LS	Mohale's Hoek District
LS	Mokhotlong District
LS	Qacha's Nek District
LS	Quthing
LS	Thaba-Tseka
LT	Alytus
LT	Kaunas
LT	Klaipėda County	Klaipeda County
LT	Marijampolė County	Marijampole County
LT	Panevėžys	Panevezys
LT	Siauliai
LT	Tauragė County	Taurage County
LT	Telsiai
LT	Utena
LT	Vilnius
LU	Capellen
LU	Clervaux
LU	Diekirch
LU	Echternach
LU	Esch-sur-Alzette
LU	Grevenmacher
LU	Luxembourg
LU	Mersch
LU	Redange
LU	Remich
LU	Vianden
LU	Wiltz
LV	Aizkraukle Municipality
LV	Alūksne Municipality	Aluksne Municipality
LV	Augšdaugava Municipality	Augsdaugava Municipality
LV	Balvi Municipality
LV	Bauska Municipality
LV	Cēsis Municipality	Cesis Municipality
LV	Daugavpils
LV	Dobele Municipality
LV	Gulbene Municipality
LV	Jelgava
LV	Jelgava Municipality
LV	Jēkabpils Municipality	Jekabpils Municipality
LV	Jūrmala	Jurmala
LV	Krāslava Municipality	Kraslava Municipality
LV	Kuldīga Municipality	Kuldiga Municipality
LV	Liepaja
LV	Limbaži Municipality	Limbazi Municipality
LV	Ludza Municipality
LV	Līvāni	Livani
LV	Madonas novads
LV	Mārupe	Marupe
LV	Ogre
LV	Olaine
LV	Preiļu novads	Preilu novads
LV	Riga
LV	Ropaži Municipality	Ropazi Municipality
LV	Rēzekne	Rezekne
LV	Rēzekne Municipality	Rezekne Municipality
LV	Salaspils Municipality
LV	Saldus Rajons
LV	Saulkrasti Municipality
LV	Sigulda Municipality
LV	Smiltene Municipality
LV	South Kurzeme Municipality
LV	Talsu novads
LV	Tukums Municipality
LV	Valka
LV	Valmiera
LV	Varakļāni Municipality	Varaklani Municipality
LV	Ventspils
LV	Ventspils Municipality
LV	Ādaži	Adazi
LV	Ķekava	Kekava
LY	Al Butnan
LY	Al Jabal al Akhdar
LY	Al Jafarah
LY	Al Jufrah
LY	Al Kufrah
LY	Al Marj
LY	Al Marqab
LY	Al Wahat
LY	An Nuqat al Khams
LY	Az Zawiyah
LY	Banghazi
LY	Darnah
LY	Ghat
LY	Jabal al Gharbi
LY	Misratah
LY	Murzuq District
LY	Nalut
LY	Sabha District
LY	Surt
LY	Tripoli
LY	Wadi al Hayat
LY	Wadi ash Shati'
MA	Beni Mellal-Khenifra
MA	Casablanca-Settat
MA	Dakhla-Oued Ed-Dahab
MA	Drâa-Tafilalet	Draa-Tafilalet
MA	Fes-Meknes
MA	Guelmim-Oued Noun
MA	Laayoune-Sakia El Hamra
MA	Marrakesh-Safi
MA	Oriental
MA	Rabat-Salé-Kénitra	Rabat-Sale-Kenitra
MA	Souss-Massa
MA	Tanger-Tetouan-Al Hoceima
MC	Municipality of Monaco
MD	Anenii Noi
MD	Basarabeasca
MD	Bender Municipality
MD	Briceni
MD	Bălţi	Balti
MD	Cahul
MD	Cantemir
MD	Chișinău Municipality	Chisinau Municipality
MD	Cimişlia	Cimislia
MD	Criuleni
MD	Călăraşi	Calarasi
MD	Căuşeni	Causeni
MD	Donduşeni	Donduseni
MD	Drochia
MD	Dubăsari District	Dubasari District
MD	Floreşti	Floresti
MD	Fălești	Falesti
MD	Gagauzia
MD	Glodeni
MD	Hînceşti	Hincesti
MD	Ialoveni
MD	Leova
MD	Nisporeni
MD	Orhei
MD	Raionul Edineţ	Raionul Edinet
MD	Raionul Ocniţa	Raionul Ocnita
MD	Rezina
MD	Rîşcani	Riscani
MD	Soroca District
MD	Stefan-Voda
MD	Strășeni	Straseni
MD	Sîngerei	Singerei
MD	Taraclia
MD	Teleneşti	Telenesti
MD	Transnistria
MD	Ungheni
MD	Şoldăneşti	Soldanesti
ME	Andrijevica
ME	Bar
ME	Berane
ME	Bijelo Polje
ME	Budva
ME	Cetinje
ME	Danilovgrad
ME	Gusinje Municipality
ME	Herceg Novi
ME	Kotor
ME	Mojkovac
ME	Opština Kolašin	Opstina Kolasin
ME	Opština Nikšić	Opstina Niksic
ME	Opština Plav	Opstina Plav
ME	Opština Plužine	Opstina Pluzine
ME	Opština Šavnik	Opstina Savnik
ME	Opština Žabljak	Opstina Zabljak
ME	Petnjica Municipality
ME	Pljevlja
ME	Podgorica
ME	Rožaje Municipality	Rozaje Municipality
ME	Tivat
ME	Tuzi Municipality
ME	Ulcinj
ME	Zeta
MG	Alaotra Mangoro
MG	Amoron'i Mania
MG	Analamanga
MG	Analanjirofo
MG	Androy
MG	Anosy
MG	Atsimo-Andrefana
MG	Atsimo-Atsinanana
MG	Atsinanana
MG	Betsiboka
MG	Boeny
MG	Bongolava
MG	Diana
MG	Fitovinany Region
MG	Ihorombe
MG	Itasy
MG	Melaky
MG	Menabe
MG	Sava
MG	Sofia
MG	Upper Matsiatra
MG	Vakinankaratra
MG	Vatovavy Region
MH	Ailinginae Atoll
MH	Ailinglaplap Atoll
MH	Ailuk Atoll
MH	Arno Atoll
MH	Aur Atoll
MH	Bikar Atoll
MH	Bikini Atoll
MH	Bokak Atoll
MH	Ebon Atoll
MH	Enewetak Atoll
MH	Erikub Atoll
MH	Jabat Island
MH	Jaluit Atoll
MH	Jemo Island
MH	Kili Island
MH	Kwajalein Atoll
MH	Lae Atoll
MH	Lib Island
MH	Likiep Atoll
MH	Majuro Atoll
MH	Maloelap Atoll
MH	Mejit Island
MH	Mili Atoll
MH	Namdrik Atoll
MH	Namu Atoll
MH	Rongelap Atoll
MH	Rongrik Atoll
MH	Taka Atoll
MH	Ujae Atoll
MH	Ujelang
MH	Utrik Atoll
MH	Wotho Atoll
MH	Wotje Atoll
MK	Arachinovo
MK	Berovo
MK	Bitola
MK	Bogdanci
MK	Bogovinje
MK	Bosilovo
MK	Brvenica
MK	Centar Zhupa
MK	Chashka
MK	Chucher Sandevo
MK	Debar
MK	Debarca
MK	Delchevo
MK	Demir Hisar
MK	Demir Kapija
MK	Dojran
MK	Dolneni
MK	Gevgelija
MK	Gostivar
MK	Grad Skopje
MK	Gradsko
MK	Ilinden
MK	Jegunovce
MK	Karbinci
MK	Kavadarci
MK	Kichevo
MK	Kochani
MK	Konche
MK	Kratovo
MK	Kriva Palanka
MK	Krivogashtani
MK	Krushevo
MK	Kumanovo
MK	Lipkovo
MK	Lozovo
MK	Makedonska Kamenica
MK	Makedonski Brod
MK	Mavrovo and Rostuša	Mavrovo and Rostusa
MK	Mogila
MK	Negotino
MK	Novaci
MK	Novo Selo
MK	Ohrid
MK	Pehchevo
MK	Petrovec
MK	Plasnica
MK	Prilep
MK	Probishtip
MK	Radovish
MK	Rankovce
MK	Resen
MK	Rosoman
MK	Shtip
MK	Sopište	Sopiste
MK	Staro Nagorichane
MK	Struga
MK	Strumica
MK	Studenichani
MK	Sveti Nikole
MK	Tearce
MK	Tetovo
MK	Valandovo
MK	Vasilevo
MK	Veles
MK	Vevchani
MK	Vinica
MK	Vrapchishte
MK	Zelenikovo
MK	Zhelino
MK	Zrnovci
MK	Češinovo-Obleševo	Cesinovo-Oblesevo
ML	Bamako
ML	Gao
ML	Kayes
ML	Kidal
ML	Koulikoro
ML	Mopti
ML	Ménaka	Menaka
ML	Sikasso
ML	Ségou	Segou
ML	Taoudénit	Taoudenit
ML	Tombouctou
MM	Ayeyarwady
MM	Bago Region
MM	Chin State
MM	Kachin State
MM	Kayah State
MM	Kayin State
MM	Magway
MM	Mandalay Region
MM	Mon
MM	Nay Pyi Taw
MM	Rakhine
MM	Sagaing Region
MM	Shan State
MM	Tanintharyi Region
MM	Yangon
MN	Arkhangai Province
MN	Bayan-Ölgii Province	Bayan-OElgii Province
MN	Bayankhongor
MN	Bulgan
MN	Central Aimak
MN	Darhan Uul
MN	Dzabkhan
MN	East Aimak
MN	East Gobi Aymag
MN	Govi-Altai Province
MN	Govĭ-Sumber	Govi-Sumber
MN	Hentiy
MN	Hovd
MN	Khövsgöl Province	Khoevsgoel Province
MN	Middle Govĭ	Middle Govi
MN	Orhon
MN	Selenge Province
MN	Sühbaatar	Suhbaatar
MN	Ulaanbaatar
MN	Uvs Province
MN	Ömnögovĭ	OEmnoegovi
MN	Övörhangay	OEvoerhangay
MO	Cotai
MO	Nossa Senhora de Fátima	Nossa Senhora de Fatima
MO	Our Lady of Carmo
MO	Saint Francis Xavier
MO	Santo António	Santo Antonio
MO	São Lourenço	Sao Lourenco
MO	São Lázaro	Sao Lazaro
MO	Sé	Se
MP	Northern Islands
MP	Rota
MP	Saipan
MP	Tinian
MQ	Martinique
MR	Adrar
MR	Assaba
MR	Brakna
MR	Dakhlet Nouadhibou
MR	Gorgol
MR	Guidimaka
MR	Hodh Ech Chargi
MR	Hodh El Gharbi
MR	Inchiri
MR	Nouakchott North
MR	Nouakchott South
MR	Nouakchott West
MR	Tagant
MR	Tiris Zemmour
MR	Trarza
MS	Saint Anthony
MS	Saint Georges
MS	Saint Peter
MT	Attard
MT	Balzan
MT	Birkirkara
MT	Birżebbuġa	Birzebbuga
MT	Bormla
MT	Dingli
MT	Floriana
MT	Ghajnsielem
MT	Il-Birgu
MT	Il-Fgura
MT	Il-Fontana
MT	Il-Gudja
MT	Il-Gżira	Il-Gzira
MT	Il-Kalkara
MT	Il-Marsa
MT	Il-Mellieħa	Il-Mellieha
MT	Il-Mosta
MT	Il-Munxar
MT	Il-Qala
MT	Il-Qrendi
MT	Il-Ħamrun	Il-Hamrun
MT	In-Nadur
MT	In-Naxxar
MT	Ir-Rabat
MT	Is-Siġġiewi	Is-Siggiewi
MT	Is-Swieqi
MT	Ix-Xagħra	Ix-Xaghra
MT	Ix-Xewkija
MT	Ix-Xgħajra	Ix-Xghajra
MT	Iż-Żebbuġ	Iz-Zebbug
MT	Iż-Żejtun	Iz-Zejtun
MT	Iż-Żurrieq	Iz-Zurrieq
MT	Kirkop
MT	L-Għarb	L-Gharb
MT	L-Għasri	L-Ghasri
MT	L-Iklin
MT	L-Imdina
MT	L-Imqabba
MT	L-Imsida
MT	L-Imġarr	L-Imgarr
MT	Lija
MT	Luqa
MT	Marsaskala
MT	Marsaxlokk
MT	Mtarfa
MT	Paola
MT	Pembroke
MT	Qormi
MT	Safi
MT	Saint John
MT	Saint Julian
MT	Saint Lawrence
MT	Saint Lucia
MT	Saint Paul’s Bay	Saint Paul's Bay
MT	Saint Venera
MT	Sannat
MT	Senglea
MT	Tal-Pietà	Tal-Pieta
MT	Tarxien
MT	Tas-Sliema
MT	Ta’ Kerċem	Ta' Kercem
MT	Ta’ Xbiex	Ta' Xbiex
MT	Valletta
MT	Victoria
MT	Ħal Għargħur	Hal Gharghur
MT	Ħal Għaxaq	Hal Ghaxaq
MT	Ħaż-Żabbar	Haz-Zabbar
MT	Ħaż-Żebbuġ	Haz-Zebbug
MU	Agalega Islands
MU	Black River
MU	Cargados Carajos
MU	Flacq
MU	Grand Port
MU	Moka
MU	Pamplemousses
MU	Plaines Wilhems
MU	Port Louis
MU	Rivière du Rempart	Riviere du Rempart
MU	Rodrigues
MU	Savanne
MV	Baa Atholhu
MV	Dhaalu Atholhu
MV	Faadhippolhu Atoll
MV	Faafu Atholhu
MV	Gaafu Alif Atoll
MV	Gaafu Dhaalu Atoll
MV	Gnyaviyani Atoll
MV	Haa Alifu Atholhu
MV	Haa Dhaalu Atholhu
MV	Kaafu Atoll
MV	Laamu
MV	Male
MV	Meemu Atholhu
MV	Noonu Atoll
MV	Northern Ari Atoll
MV	Raa Atoll
MV	Seenu
MV	Shaviyani Atholhu
MV	Southern Ari Atoll
MV	Thaa Atholhu
MV	Vaavu Atholhu
MW	Central Region
MW	Northern Region
MW	Southern Region
MX	Aguascalientes
MX	Baja California
MX	Baja California Sur
MX	Campeche
MX	Chiapas
MX	Chihuahua
MX	Coahuila
MX	Colima
MX	Durango
MX	Guanajuato
MX	Guerrero
MX	Hidalgo
MX	Jalisco
MX	Mexico City
MX	Michoacán	Michoacan
MX	Morelos
MX	México	Mexico
MX	Nayarit
MX	Nuevo León	Nuevo Leon
MX	Oaxaca
MX	Puebla
MX	Querétaro	Queretaro
MX	Quintana Roo
MX	San Luis Potosí	San Luis Potosi
MX	Sinaloa
MX	Sonora
MX	Tabasco
MX	Tamaulipas
MX	Tlaxcala
MX	Veracruz
MX	Yucatán	Yucatan
MX	Zacatecas
MY	Johor
MY	Kedah
MY	Kelantan
MY	Kuala Lumpur
MY	Labuan
MY	Melaka
MY	Negeri Sembilan
MY	Pahang
MY	Penang
MY	Perak
MY	Perlis
MY	Putrajaya
MY	Sabah
MY	Sarawak
MY	Selangor
MY	Terengganu
MZ	Cabo Delgado Province
MZ	Gaza Province
MZ	Inhambane Province
MZ	Manica
MZ	Maputo City
MZ	Maputo Province
MZ	Nampula
MZ	Niassa Province
MZ	Sofala
MZ	Tete
MZ	Zambezia Province
NA	Erongo Region
NA	Hardap Region
NA	Karas Region
NA	Kavango East
NA	Kavango West
NA	Khomas Region
NA	Kunene Region
NA	Ohangwena Region
NA	Omaheke Region
NA	Omusati Region
NA	Oshana Region
NA	Oshikoto Region
NA	Otjozondjupa Region
NA	Zambezi Region
NC	Loyalty Islands
NC	North Province
NC	South Province
NE	Agadez
NE	Diffa
NE	Dosso Region
NE	Maradi Region
NE	Niamey
NE	Tahoua Region
NE	Tillabéri Region	Tillaberi Region
NE	Zinder Region
NG	Abia State
NG	Adamawa
NG	Akwa Ibom State
NG	Anambra
NG	Bauchi
NG	Bayelsa State
NG	Benue State
NG	Borno State
NG	Cross River State
NG	Delta
NG	Ebonyi State
NG	Edo State
NG	Ekiti State
NG	Enugu State
NG	FCT
NG	Gombe State
NG	Imo State
NG	Jigawa State
NG	Kaduna State
NG	Kano State
NG	Katsina State
NG	Kebbi
NG	Kogi State
NG	Kwara State
NG	Lagos
NG	Nasarawa State
NG	Niger State
NG	Ogun State
NG	Ondo State
NG	Osun State
NG	Oyo State
NG	Plateau State
NG	Rivers State
NG	Sokoto
NG	Taraba State
NG	Yobe State
NG	Zamfara State
NI	Boaco Department
NI	Carazo Department
NI	Chinandega Department
NI	Chontales Department
NI	Estelí Department	Esteli Department
NI	Granada Department
NI	Jinotega Department
NI	León Department	Leon Department
NI	Madriz Department
NI	Managua Department
NI	Masaya Department
NI	Matagalpa Department
NI	North Caribbean Coast
NI	Nueva Segovia Department
NI	Rivas Department
NI	Río San Juan Department	Rio San Juan Department
NI	South Caribbean Coast
NL	Drenthe
NL	Flevoland
NL	Friesland
NL	Gelderland
NL	Groningen
NL	Limburg
NL	North Brabant
NL	North Holland
NL	Overijssel
NL	South Holland
NL	Utrecht
NL	Zeeland
NO	Agder
NO	Akershus
NO	Buskerud
NO	Finnmark
NO	Innlandet
NO	Møre og Romsdal	More og Romsdal
NO	Nordland
NO	Oslo
NO	Rogaland
NO	Telemark
NO	Troms
NO	Trøndelag	Trondelag
NO	Vestfold
NO	Vestland
NO	Østfold	Ostfold
NP	Bagmati Province
NP	Gandaki Pradesh
NP	Karnali Pradesh
NP	Koshi
NP	Lumbini Province
NP	Madhesh
NP	Sudurpashchim Pradesh
NR	Aiwo District
NR	Anabar District
NR	Anetan District
NR	Anibare District
NR	Baiti District
NR	Boe District
NR	Buada District
NR	Denigomodu District
NR	Ewa District
NR	Ijuw District
NR	Meneng District
NR	Nibok District
NR	Uaboe District
NR	Yaren District
NZ	Auckland
NZ	Bay of Plenty
NZ	Canterbury
NZ	Chatham Islands
NZ	Gisborne
NZ	Hawke's Bay Region
NZ	Manawatu-Wanganui
NZ	Marlborough
NZ	Nelson Region
NZ	Northland
NZ	Otago
NZ	Southland
NZ	Taranaki Region
NZ	Tasman District
NZ	Waikato Region
NZ	Wellington Region
NZ	West Coast
OM	Ad Dakhiliyah
OM	Ad Dhahirah
OM	Al Batinah North
OM	Al Batinah South
OM	Al Buraimi
OM	Al Wusta Governorate
OM	Dhofar
OM	Musandam Governorate
OM	Muscat
OM	Northeastern Governorate
OM	Southeastern Governorate
PA	Bocas del Toro Province
PA	Chiriquí Province	Chiriqui Province
PA	Coclé	Cocle
PA	Colón	Colon
PA	Darién	Darien
PA	Embera
PA	Guna Yala
PA	Herrera Province
PA	Los Santos Province
PA	Naso Tjër Di	Naso Tjer Di
PA	Ngöbe-Buglé Comarca	Ngoebe-Bugle Comarca
PA	Panamá	Panama
PA	Panamá Oeste Province	Panama Oeste Province
PA	Veraguas Province
PE	Amazonas
PE	Ancash
PE	Apurímac Department	Apurimac Department
PE	Arequipa
PE	Ayacucho
PE	Cajamarca Department
PE	Callao
PE	Cuzco Department
PE	Huancavelica
PE	Huánuco Department	Huanuco Department
PE	Ica
PE	Junin
PE	La Libertad
PE	Lambayeque
PE	Lima Province
PE	Lima region
PE	Loreto
PE	Madre de Dios
PE	Moquegua Department
PE	Pasco
PE	Piura
PE	Puno
PE	San Martín Department	San Martin Department
PE	Tacna
PE	Tumbes
PE	Ucayali
PF	Austral Islands
PF	Leeward Islands
PF	Marquesas Islands
PF	Tuamotu-Gambier Islands
PF	Îles du Vent	Iles du Vent
PG	Bougainville
PG	Central Province
PG	Chimbu Province
PG	East New Britain Province
PG	East Sepik Province
PG	Eastern Highlands Province
PG	Enga Province
PG	Gulf Province
PG	Hela Province
PG	Jiwaka Province
PG	Madang Province
PG	Manus Province
PG	Milne Bay Province
PG	Morobe Province
PG	National Capital
PG	New Ireland
PG	Oro Province
PG	Sandaun Province
PG	Southern Highlands Province
PG	West New Britain Province
PG	Western Highlands Province
PG	Western Province
PH	Autonomous Region in Muslim Mindanao
PH	Bicol Region
PH	Cagayan Valley
PH	Calabarzon
PH	Caraga
PH	Central Luzon
PH	Central Visayas
PH	Cordillera
PH	Davao Region
PH	Eastern Visayas
PH	Ilocos
PH	Mimaropa
PH	National Capital Region
PH	Northern Mindanao
PH	Soccsksargen
PH	Western Visayas
PH	Zamboanga Peninsula
PK	Azad Kashmir
PK	Balochistan
PK	Gilgit-Baltistan
PK	Islamabad
PK	Khyber Pakhtunkhwa
PK	Punjab
PK	Sindh
PL	Greater Poland
PL	Kujawsko-Pomorskie
PL	Lesser Poland
PL	Lower Silesia
PL	Lublin
PL	Lubusz
PL	Mazovia
PL	Opole Voivodeship
PL	Podlasie
PL	Pomerania
PL	Silesia
PL	Subcarpathia
PL	Warmia-Masuria
PL	West Pomerania
PL	Łódź Voivodeship	Lodz Voivodeship
PL	Świętokrzyskie	Swietokrzyskie
PM	Miquelon-Langlade
PM	Saint-Pierre
PR	Adjuntas
PR	Aguada
PR	Aguadilla
PR	Aguas Buenas
PR	Aibonito
PR	Arecibo
PR	Arroyo
PR	Añasco	Anasco
PR	Barceloneta
PR	Barranquitas
PR	Bayamón	Bayamon
PR	Cabo Rojo
PR	Caguas
PR	Camuy
PR	Canóvanas	Canovanas
PR	Carolina
PR	Cataño	Catano
PR	Cayey
PR	Ceiba
PR	Ciales
PR	Cidra
PR	Coamo
PR	Comerío	Comerio
PR	Corozal
PR	Culebra
PR	Dorado
PR	Fajardo
PR	Florida
PR	Guayama
PR	Guayanilla
PR	Guaynabo
PR	Gurabo
PR	Guánica	Guanica
PR	Hatillo
PR	Hormigueros
PR	Humacao
PR	Isabela
PR	Jayuya
PR	Juana Díaz	Juana Diaz
PR	Juncos
PR	Lajas
PR	Lares
PR	Las Marías	Las Marias
PR	Las Piedras
PR	Loíza	Loiza
PR	Luquillo
PR	Manatí	Manati
PR	Maricao
PR	Maunabo
PR	Mayagüez	Mayagueez
PR	Moca
PR	Morovis
PR	Naguabo
PR	Naranjito
PR	Orocovis
PR	Patillas
PR	Peñuelas	Penuelas
PR	Ponce
PR	Quebradillas
PR	Rincón	Rincon
PR	Río Grande	Rio Grande
PR	Sabana Grande
PR	Salinas
PR	San Germán	San German
PR	San Juan
PR	San Lorenzo
PR	San Sebastián	San Sebastian
PR	Santa Isabel
PR	Toa Alta
PR	Toa Baja
PR	Trujillo Alto
PR	Utuado
PR	Vega Alta
PR	Vega Baja
PR	Vieques
PR	Villalba
PR	Yabucoa
PR	Yauco
PS	Gaza Strip
PS	West Bank
PT	Aveiro
PT	Azores
PT	Beja
PT	Braga
PT	Bragança	Braganca
PT	Castelo Branco
PT	Coimbra
PT	Faro
PT	Guarda
PT	Leiria
PT	Lisbon
PT	Madeira
PT	Portalegre
PT	Porto
PT	Santarém	Santarem
PT	Setúbal	Setubal
PT	Viana do Castelo
PT	Vila Real
PT	Viseu
PT	Évora	Evora
PW	Aimeliik
PW	Airai
PW	Angaur
PW	Hatohobei
PW	Kayangel
PW	Koror
PW	Melekeok
PW	Ngaraard
PW	Ngarchelong
PW	Ngardmau
PW	Ngatpang
PW	Ngchesar
PW	Ngeremlengui
PW	Ngiwal
PW	Peleliu
PW	Sonsorol
PY	Alto Paraguay
PY	Alto Paraná Department	Alto Parana Department
PY	Amambay Department
PY	Asuncion
PY	Boquerón Department	Boqueron Department
PY	Caaguazú Department	Caaguazu Department
PY	Caazapá	Caazapa
PY	Canindeyú	Canindeyu
PY	Central Department
PY	Concepción	Concepcion
PY	Cordillera Department
PY	Guairá	Guaira
PY	Itapúa	Itapua
PY	Misiones Department
PY	Paraguarí	Paraguari
PY	Presidente Hayes
PY	San Pedro Department
PY	Ñeembucú Department	Neembucu Department
QA	Al Daayen
QA	Al Khor
QA	Al Wakrah
QA	Al-Shahaniya
QA	Baladiyat ad Dawhah
QA	Baladiyat ar Rayyan
QA	Madinat ash Shamal
QA	Umm Salal
RE	Reunion
RO	Alba County
RO	Arad County
RO	Arges
RO	Bacău County	Bacau County
RO	Bihor County
RO	Bistrița-Năsăud County	Bistrita-Nasaud County
RO	Botoșani County	Botosani County
RO	Brașov County	Brasov County
RO	Brăila County	Braila County
RO	Bucharest
RO	Buzău County	Buzau County
RO	Caraș-Severin County	Caras-Severin County
RO	Cluj County
RO	Constanța County	Constanta County
RO	Covasna County
RO	Călărași County	Calarasi County
RO	Dolj
RO	Dâmbovița County	Dambovita County
RO	Galați County	Galati County
RO	Giurgiu County
RO	Gorj County
RO	Harghita County
RO	Hunedoara County
RO	Ialomița County	Ialomita County
RO	Iași County	Iasi County
RO	Ilfov
RO	Maramureş	Maramures
RO	Mehedinți County	Mehedinti County
RO	Mureș County	Mures County
RO	Neamț County	Neamt County
RO	Olt
RO	Prahova
RO	Satu Mare County
RO	Sibiu County
RO	Suceava
RO	Sălaj County	Salaj County
RO	Teleorman County
RO	Timiș County	Timis County
RO	Tulcea County
RO	Vaslui County
RO	Vrancea
RO	Vâlcea County	Valcea County
RS	Central Serbia
RS	Vojvodina
RU	Adygeya Republic
RU	Altai
RU	Altai Krai
RU	Amur Oblast
RU	Arkhangelskaya
RU	Astrakhan Oblast
RU	Bashkortostan Republic
RU	Belgorod Oblast
RU	Bryansk Oblast
RU	Buryatiya Republic
RU	Chechnya
RU	Chelyabinsk
RU	Chukotka
RU	Chuvash Republic
RU	Dagestan
RU	Ingushetiya Republic
RU	Irkutsk Oblast
RU	Ivanovo Oblast
RU	Jewish Autonomous Oblast
RU	Kabardino-Balkariya Republic
RU	Kaliningrad Oblast
RU	Kalmykiya Republic
RU	Kaluga Oblast
RU	Kamchatka
RU	Karachayevo-Cherkesiya Republic
RU	Karelia
RU	Khabarovsk
RU	Khakasiya Republic
RU	Khanty-Mansia
RU	Kirov Oblast
RU	Komi
RU	Kostroma Oblast
RU	Krasnodar Krai
RU	Krasnoyarsk Krai
RU	Kurgan Oblast
RU	Kursk Oblast
RU	Kuzbass
RU	Leningradskaya Oblast'
RU	Lipetsk Oblast
RU	Magadan Oblast
RU	Mariy-El Republic
RU	Mordoviya Republic
RU	Moscow
RU	Moscow Oblast
RU	Murmansk
RU	Nenets
RU	Nizhny Novgorod Oblast
RU	North Ossetia–Alania	North Ossetia-Alania
RU	Novgorod Oblast
RU	Novosibirsk Oblast
RU	Omsk Oblast
RU	Orenburg Oblast
RU	Oryol oblast
RU	Penza Oblast
RU	Perm Krai
RU	Primorye
RU	Pskov Oblast
RU	Republic of Tyva
RU	Rostov
RU	Ryazan Oblast
RU	Sakha
RU	Sakhalin Oblast
RU	Samara Oblast
RU	Saratov Oblast
RU	Smolensk Oblast
RU	St. Petersburg
RU	Stavropol Kray
RU	Sverdlovsk Oblast
RU	Tambov Oblast
RU	Tatarstan Republic
RU	Tomsk Oblast
RU	Tula Oblast
RU	Tver Oblast
RU	Tyumen Oblast
RU	Udmurtiya Republic
RU	Ulyanovsk
RU	Vladimir Oblast
RU	Volgograd Oblast
RU	Vologda Oblast
RU	Voronezh Oblast
RU	Yamalo-Nenets
RU	Yaroslavl Oblast
RU	Zabaykalskiy (Transbaikal) Kray
RW	Eastern Province
RW	Kigali
RW	Northern Province
RW	Southern Province
RW	Western Province
SA	'Asir Region
SA	Al Bahah Region
SA	Al Jawf Region
SA	Al-Qassim Region
SA	Eastern Province
SA	Ha'il Region
SA	Jazan Region
SA	Mecca Region
SA	Medina Region
SA	Najran Region
SA	Northern Borders Region
SA	Riyadh Region
SA	Tabuk Region
SB	Central Province
SB	Choiseul Province
SB	Guadalcanal Province
SB	Honiara
SB	Isabel Province
SB	Makira-Ulawa Province
SB	Malaita Province
SB	Rennell and Bellona Province
SB	Temotu Province
SB	Western Province
SC	Anse Boileau
SC	Anse Etoile
SC	Anse Royale
SC	Anse-aux-Pins
SC	Au Cap
SC	Baie Lazare
SC	Baie Sainte Anne
SC	Beau Vallon
SC	Bel Air
SC	Bel Ombre
SC	Cascade
SC	Glacis
SC	Grand Anse Mahe
SC	Grand Anse Praslin
SC	Ile Perseverance I
SC	Ile Perseverance II
SC	La Digue and Inner Islands
SC	La Rivière Anglaise	La Riviere Anglaise
SC	Les Mamelles
SC	Mont Buxton
SC	Mont Fleuri
SC	Outer Islands
SC	Plaisance
SC	Pointe La Rue
SC	Port Glaud
SC	Roche Caiman
SC	Saint Louis
SC	Takamaka
SD	Al Jazirah
SD	Al Qaḑārif	Al Qadarif
SD	Blue Nile
SD	Central Darfur
SD	Eastern Darfur
SD	Kassala
SD	Khartoum
SD	North Kordofan
SD	Northern Darfur
SD	Northern State
SD	Red Sea
SD	River Nile
SD	Sennar
SD	Southern Darfur
SD	Southern Kordofan
SD	West Kordofan
SD	Western Darfur
SD	White Nile
SE	Blekinge
SE	Dalarna
SE	Gotland
SE	Gävleborg	Gaevleborg
SE	Halland
SE	Jämtland	Jaemtland
SE	Jönköping	Joenkoeping
SE	Kalmar
SE	Kronoberg
SE	Norrbotten
SE	Skåne	Skane
SE	Stockholm
SE	Södermanland	Soedermanland
SE	Uppsala
SE	Värmland	Vaermland
SE	Västerbotten	Vaesterbotten
SE	Västernorrland	Vaesternorrland
SE	Västmanland	Vaestmanland
SE	Västra Götaland	Vaestra Goetaland
SE	Örebro	OErebro
SE	Östergötland	OEstergoetland
SH	Ascension
SH	Saint Helena
SH	Tristan da Cunha
SI	Destrnik
SI	Dobrna
SI	Dol pri Ljubljani
SI	Dolenjske Toplice
SI	Gorje
SI	Grad
SI	Hajdina
SI	Komenda
SI	Ljubljana
SI	Ljutomer
SI	Logatec
SI	Log–Dragomer	Log-Dragomer
SI	Lukovica
SI	Municipality of Ajdovščina	Municipality of Ajdovscina
SI	Municipality of Ankaran
SI	Municipality of Apače	Municipality of Apace
SI	Municipality of Beltinci
SI	Municipality of Benedikt
SI	Municipality of Bistrica ob Sotli
SI	Municipality of Bled
SI	Municipality of Bloke
SI	Municipality of Bohinj
SI	Municipality of Borovnica
SI	Municipality of Bovec
SI	Municipality of Braslovče	Municipality of Braslovce
SI	Municipality of Brda
SI	Municipality of Brezovica
SI	Municipality of Brežice	Municipality of Brezice
SI	Municipality of Cankova
SI	Municipality of Cerklje na Gorenjskem
SI	Municipality of Cerknica
SI	Municipality of Cerkno
SI	Municipality of Cerkvenjak
SI	Municipality of Cirkulane
SI	Municipality of Divača	Municipality of Divaca
SI	Municipality of Dobje
SI	Municipality of Dobrepolje
SI	Municipality of Dobrova–Polhov Gradec	Municipality of Dobrova-Polhov Gradec
SI	Municipality of Dobrovnik
SI	Municipality of Domžale	Municipality of Domzale
SI	Municipality of Dornava
SI	Municipality of Dravograd
SI	Municipality of Duplek
SI	Municipality of Gorenja Vas–Poljane	Municipality of Gorenja Vas-Poljane
SI	Municipality of Gorišnica	Municipality of Gorisnica
SI	Municipality of Gornja Radgona
SI	Municipality of Gornji Grad
SI	Municipality of Gornji Petrovci
SI	Municipality of Grosuplje
SI	Municipality of Hodoš	Municipality of Hodos
SI	Municipality of Horjul
SI	Municipality of Hoče–Slivnica	Municipality of Hoce-Slivnica
SI	Municipality of Hrastnik
SI	Municipality of Hrpelje–Kozina	Municipality of Hrpelje-Kozina
SI	Municipality of Idrija
SI	Municipality of Ig
SI	Municipality of Ilirska Bistrica
SI	Municipality of Ivančna Gorica	Municipality of Ivancna Gorica
SI	Municipality of Izola
SI	Municipality of Jesenice
SI	Municipality of Jezersko
SI	Municipality of Juršinci	Municipality of Jursinci
SI	Municipality of Kamnik
SI	Municipality of Kanal ob Soči	Municipality of Kanal ob Soci
SI	Municipality of Kidričevo	Municipality of Kidricevo
SI	Municipality of Kobarid
SI	Municipality of Kobilje
SI	Municipality of Komen
SI	Municipality of Kostanjevica na Krki
SI	Municipality of Kostel
SI	Municipality of Kozje
SI	Municipality of Kočevje	Municipality of Kocevje
SI	Municipality of Kranjska Gora
SI	Municipality of Križevci	Municipality of Krizevci
SI	Municipality of Kungota
SI	Municipality of Kuzma
SI	Municipality of Laško	Municipality of Lasko
SI	Municipality of Lenart
SI	Municipality of Lendava
SI	Municipality of Litija
SI	Municipality of Ljubno
SI	Municipality of Lovrenc na Pohorju
SI	Municipality of Loška Dolina	Municipality of Loska Dolina
SI	Municipality of Loški Potok	Municipality of Loski Potok
SI	Municipality of Luče	Municipality of Luce
SI	Municipality of Majšperk	Municipality of Majsperk
SI	Municipality of Makole
SI	Municipality of Markovci
SI	Municipality of Medvode
SI	Municipality of Mengeš	Municipality of Menges
SI	Municipality of Metlika
SI	Municipality of Mežica	Municipality of Mezica
SI	Municipality of Miklavž na Dravskem Polju	Municipality of Miklavz na Dravskem Polju
SI	Municipality of Miren–Kostanjevica	Municipality of Miren-Kostanjevica
SI	Municipality of Mirna
SI	Municipality of Mirna Peč	Municipality of Mirna Pec
SI	Municipality of Mislinja
SI	Municipality of Mokronog–Trebelno	Municipality of Mokronog-Trebelno
SI	Municipality of Moravske Toplice
SI	Municipality of Moravče	Municipality of Moravce
SI	Municipality of Mozirje
SI	Municipality of Muta
SI	Municipality of Naklo
SI	Municipality of Nazarje
SI	Municipality of Odranci
SI	Municipality of Oplotnica
SI	Municipality of Ormož	Municipality of Ormoz
SI	Municipality of Osilnica
SI	Municipality of Piran
SI	Municipality of Podlehnik
SI	Municipality of Podvelka
SI	Municipality of Podčetrtek	Municipality of Podcetrtek
SI	Municipality of Poljčane	Municipality of Poljcane
SI	Municipality of Polzela
SI	Municipality of Postojna
SI	Municipality of Preddvor
SI	Municipality of Prevalje
SI	Municipality of Puconci
SI	Municipality of Radenci
SI	Municipality of Radeče	Municipality of Radece
SI	Municipality of Radlje ob Dravi
SI	Municipality of Ravne na Koroškem	Municipality of Ravne na Koroskem
SI	Municipality of Razkrižje	Municipality of Razkrizje
SI	Municipality of Rače–Fram	Municipality of Race-Fram
SI	Municipality of Renče–Vogrsko	Municipality of Rence-Vogrsko
SI	Municipality of Rečica ob Savinji	Municipality of Recica ob Savinji
SI	Municipality of Ribnica
SI	Municipality of Ribnica na Pohorju
SI	Municipality of Rogatec
SI	Municipality of Rogaška Slatina	Municipality of Rogaska Slatina
SI	Municipality of Rogašovci	Municipality of Rogasovci
SI	Municipality of Ruše	Municipality of Ruse
SI	Municipality of Selnica ob Dravi
SI	Municipality of Semič	Municipality of Semic
SI	Municipality of Sevnica
SI	Municipality of Sežana	Municipality of Sezana
SI	Municipality of Slovenska Bistrica
SI	Municipality of Slovenske Konjice
SI	Municipality of Sodražica	Municipality of Sodrazica
SI	Municipality of Solčava	Municipality of Solcava
SI	Municipality of Središče ob Dravi	Municipality of Sredisce ob Dravi
SI	Municipality of Starše	Municipality of Starse
SI	Municipality of Straža	Municipality of Straza
SI	Municipality of Sveta Ana
SI	Municipality of Sveta Trojica v Slovenskih Goricah
SI	Municipality of Sveti Andraž v Slovenskih Goricah	Municipality of Sveti Andraz v Slovenskih Goricah
SI	Municipality of Sveti Jurij ob Ščavnici	Municipality of Sveti Jurij ob Scavnici
SI	Municipality of Sveti Jurij v Slovenskih Goricah
SI	Municipality of Sveti Tomaž	Municipality of Sveti Tomaz
SI	Municipality of Tabor
SI	Municipality of Tišina	Municipality of Tisina
SI	Municipality of Tolmin
SI	Municipality of Trbovlje
SI	Municipality of Trnovska Vas
SI	Municipality of Trzin
SI	Municipality of Tržič	Municipality of Trzic
SI	Municipality of Turnišče	Municipality of Turnisce
SI	Municipality of Velika Polana
SI	Municipality of Velike Lašče	Municipality of Velike Lasce
SI	Municipality of Veržej	Municipality of Verzej
SI	Municipality of Videm
SI	Municipality of Vipava
SI	Municipality of Vitanje
SI	Municipality of Vodice
SI	Municipality of Vojnik
SI	Municipality of Vransko
SI	Municipality of Vrhnika
SI	Municipality of Vuzenica
SI	Municipality of Zagorje ob Savi
SI	Municipality of Zavrč	Municipality of Zavrc
SI	Municipality of Zreče	Municipality of Zrece
SI	Municipality of Črenšovci	Municipality of Crensovci
SI	Municipality of Črna na Koroškem	Municipality of Crna na Koroskem
SI	Municipality of Črnomelj	Municipality of Crnomelj
SI	Municipality of Šalovci	Municipality of Salovci
SI	Municipality of Šempeter–Vrtojba	Municipality of Sempeter-Vrtojba
SI	Municipality of Šentilj	Municipality of Sentilj
SI	Municipality of Šentjernej	Municipality of Sentjernej
SI	Municipality of Šentrupert	Municipality of Sentrupert
SI	Municipality of Šenčur	Municipality of Sencur
SI	Municipality of Škocjan	Municipality of Skocjan
SI	Municipality of Škofljica	Municipality of Skofljica
SI	Municipality of Šmarje pri Jelšah	Municipality of Smarje pri Jelsah
SI	Municipality of Šmarješke Toplice	Municipality of Smarjeske Toplice
SI	Municipality of Šmartno ob Paki	Municipality of Smartno ob Paki
SI	Municipality of Šmartno pri Litiji	Municipality of Smartno pri Litiji
SI	Municipality of Šoštanj	Municipality of Sostanj
SI	Municipality of Štore	Municipality of Store
SI	Municipality of Žalec	Municipality of Zalec
SI	Municipality of Železniki	Municipality of Zelezniki
SI	Municipality of Žetale	Municipality of Zetale
SI	Municipality of Žiri	Municipality of Ziri
SI	Municipality of Žirovnica	Municipality of Zirovnica
SI	Municipality of Žužemberk	Municipality of Zuzemberk
SI	Pesnica
SI	Pivka
SI	Prebold
SI	Radovljica
SI	Sentjur
SI	Trebnje
SI	Urban Municipality of Celje
SI	Urban Municipality of Koper
SI	Urban Municipality of Kranj
SI	Urban Municipality of Krško	Urban Municipality of Krsko
SI	Urban Municipality of Maribor
SI	Urban Municipality of Murska Sobota
SI	Urban Municipality of Nova Gorica
SI	Urban Municipality of Novo Mesto
SI	Urban Municipality of Ptuj
SI	Urban Municipality of Slovenj Gradec
SI	Urban Municipality of Velenje
SI	Škofja Loka	Skofja Loka
SJ	Jan Mayen
SJ	Svalbard
SK	Banská Bystrica Region	Banska Bystrica Region
SK	Bratislava Region
SK	Košice Region	Kosice Region
SK	Nitra Region
SK	Prešov Region	Presov Region
SK	Trenčín Region	Trencin Region
SK	Trnava Region
SK	Žilina Region	Zilina Region
SL	Eastern Province
SL	North West
SL	Northern Province
SL	Southern Province
SL	Western Area
SM	Acquaviva
SM	Borgo Maggiore
SM	Chiesanuova
SM	Domagnano
SM	Faetano
SM	Fiorentino
SM	Montegiardino
SM	San Marino
SM	Serravalle
SN	Dakar
SN	Diourbel Region
SN	Fatick
SN	Kaffrine
SN	Kaolack
SN	Kedougou
SN	Kolda
SN	Louga
SN	Matam
SN	Saint-Louis
SN	Sédhiou	Sedhiou
SN	Tambacounda
SN	Thies
SN	Ziguinchor
SO	Awdal
SO	Bakool
SO	Banaadir
SO	Bari
SO	Bay
SO	Galguduud
SO	Gedo
SO	Hiiraan
SO	Lower Juba
SO	Lower Shabeelle
SO	Middle Juba
SO	Middle Shabele
SO	Mudug
SO	Nugaal
SO	Sanaag
SO	Sool
SO	Togdheer
SO	Woqooyi Galbeed
SR	Brokopondo District
SR	Commewijne District
SR	Coronie District
SR	Marowijne District
SR	Nickerie District
SR	Para District
SR	Paramaribo District
SR	Saramacca District
SR	Sipaliwini District
SR	Wanica District
SS	Central Equatoria
SS	Eastern Equatoria
SS	Jonglei
SS	Lakes
SS	Northern Bahr al Ghazal
SS	Unity
SS	Upper Nile
SS	Warrap
SS	Western Bahr al Ghazal
SS	Western Equatoria
ST	Príncipe	Principe
ST	São Tomé Island	Sao Tome Island
SV	Ahuachapan
SV	Cabanas
SV	Chalatenango Department
SV	Cuscatlan
SV	La Libertad Department
SV	La Paz Department
SV	La Union
SV	Morazan
SV	San Miguel Department
SV	San Salvador Department
SV	San Vicente Department
SV	Santa Ana Department
SV	Sonsonate Department
SV	Usulutan
SY	Al-Hasakah
SY	Aleppo
SY	Damascus Governorate
SY	Daraa
SY	Deir ez-Zor
SY	Hama
SY	Homs
SY	Idlib
SY	Latakia
SY	Quneitra
SY	Raqqa
SY	Rif-dimashq
SY	Suwayda
SY	Tartus
SZ	Hhohho Region
SZ	Lubombo Region
SZ	Manzini Region
SZ	Shiselweni
TD	Barh el Gazel
TD	Batha
TD	Borkou
TD	Chari-Baguirmi
TD	Ennedi-Est
TD	Ennedi-Ouest
TD	Guéra	Guera
TD	Hadjer-Lamis
TD	Kanem
TD	Lac
TD	Logone Occidental
TD	Logone Oriental
TD	Mandoul
TD	Mayo-Kebbi Est
TD	Mayo-Kebbi Ouest
TD	Moyen-Chari
TD	N’Djaména	N'Djamena
TD	Ouadaï	Ouadai
TD	Salamat
TD	Sila
TD	Tandjilé	Tandjile
TD	Tibesti
TD	Wadi Fira
TF	Crozet
TF	Kerguelen
TF	Saint-Paul-et-Amsterdam
TF	Terre-Adélie	Terre-Adelie
TF	Îles Éparses	Iles Eparses
TG	Centrale
TG	Kara
TG	Maritime
TG	Plateaux
TG	Savanes
TH	Amnat Charoen
TH	Ang Thong
TH	Bangkok
TH	Bueng Kan
TH	Buriram
TH	Chachoengsao
TH	Chai Nat
TH	Chaiyaphum
TH	Chanthaburi
TH	Chiang Mai
TH	Chiang Rai
TH	Chon Buri
TH	Chumphon
TH	Kalasin
TH	Kamphaeng Phet
TH	Kanchanaburi
TH	Khon Kaen
TH	Krabi
TH	Lampang
TH	Lamphun
TH	Loei
TH	Lopburi
TH	Mae Hong Son
TH	Maha Sarakham
TH	Mukdahan
TH	Nakhon Nayok
TH	Nakhon Pathom
TH	Nakhon Phanom
TH	Nakhon Ratchasima
TH	Nakhon Sawan
TH	Nakhon Si Thammarat
TH	Nan
TH	Narathiwat
TH	Nong Bua Lamphu
TH	Nong Khai
TH	Nonthaburi
TH	Pathum Thani
TH	Pattani
TH	Phang Nga
TH	Phatthalung
TH	Phayao
TH	Phetchabun
TH	Phetchaburi
TH	Phichit
TH	Phitsanulok
TH	Phra Nakhon Si Ayutthaya
TH	Phrae
TH	Phuket
TH	Prachin Buri
TH	Prachuap Khiri Khan
TH	Ranong province
TH	Ratchaburi
TH	Rayong
TH	Roi Et
TH	Sa Kaeo
TH	Sakon Nakhon
TH	Samut Prakan
TH	Samut Sakhon
TH	Samut Songkhram
TH	Saraburi
TH	Satun
TH	Si Sa Ket
TH	Sing Buri
TH	Songkhla
TH	Sukhothai
TH	Suphan Buri
TH	Surat Thani
TH	Surin
TH	Tak
TH	Trang
TH	Trat
TH	Ubon Ratchathani
TH	Udon Thani
TH	Uthai Thani
TH	Uttaradit
TH	Yala
TH	Yasothon
TJ	Dushanbe
TJ	Gorno-Badakhshan
TJ	Khatlon Province
TJ	Republican Subordination
TJ	Sughd
TK	Atafu
TK	Fakaofo
TK	Nukunonu
TL	Aileu
TL	Ainaro
TL	Baucau
TL	Bobonaro
TL	Cova Lima
TL	Dili Municipality
TL	Ermera
TL	Lautém	Lautem
TL	Liquiçá	Liquica
TL	Manatuto
TL	Manufahi
TL	Oecusse
TL	Viqueque
TM	Ahal
TM	Ashgabat
TM	Balkan
TM	Dasoguz
TM	Lebap
TM	Mary
TN	Ariana Governorate
TN	Ben Arous Governorate
TN	Bizerte Governorate
TN	Béja Governorate	Beja Governorate
TN	Gabès Governorate	Gabes Governorate
TN	Gafsa
TN	Jendouba Governorate
TN	Kairouan
TN	Kasserine Governorate
TN	Kebili Governorate
TN	Kef Governorate
TN	Mahdia Governorate
TN	Manouba
TN	Medenine Governorate
TN	Monastir Governorate
TN	Nabeul Governorate
TN	Sfax Governorate
TN	Sidi Bouzid Governorate
TN	Siliana Governorate
TN	Sousse Governorate
TN	Tataouine
TN	Tozeur Governorate
TN	Tunis Governorate
TN	Zaghouan Governorate
TO	Haapai
TO	Niuas
TO	Tongatapu
TO	Vavau
TO	ʻEua	'Eua
TR	Adana
TR	Adıyaman Province	Adiyaman Province
TR	Afyonkarahisar Province
TR	Aksaray
TR	Amasya
TR	Ankara
TR	Antalya
TR	Ardahan
TR	Artvin
TR	Aydın	Aydin
TR	Ağrı	Agri
TR	Balıkesir	Balikesir
TR	Bartın	Bartin
TR	Batman
TR	Bayburt Province
TR	Bilecik
TR	Bingöl	Bingoel
TR	Bitlis
TR	Bolu
TR	Burdur
TR	Bursa Province
TR	Canakkale
TR	Denizli
TR	Diyarbakır Province	Diyarbakir Province
TR	Düzce	Duzce
TR	Edirne
TR	Elazığ	Elazig
TR	Erzincan
TR	Erzurum
TR	Eskişehir	Eskisehir
TR	Gaziantep
TR	Giresun
TR	Gümüşhane Province	Guemueshane Province
TR	Hakkâri	Hakkari
TR	Hatay
TR	Isparta
TR	Istanbul
TR	Iğdır	Igdir
TR	Kahramanmaraş	Kahramanmaras
TR	Karabük Province	Karabuek Province
TR	Karaman
TR	Kars Province
TR	Kastamonu
TR	Kayseri
TR	Kilis
TR	Kocaeli
TR	Konya
TR	Kütahya	Kuetahya
TR	Kırklareli	Kirklareli
TR	Kırıkkale	Kirikkale
TR	Kırşehir	Kirsehir
TR	Malatya
TR	Manisa
TR	Mardin
TR	Mersin
TR	Muğla	Mugla
TR	Muş	Mus
TR	Nevşehir Province	Nevsehir Province
TR	Niğde Province	Nigde Province
TR	Ordu
TR	Osmaniye
TR	Rize Province
TR	Sakarya
TR	Samsun
TR	Siirt
TR	Sinop
TR	Sivas
TR	Tekirdağ	Tekirdag
TR	Tokat Province
TR	Trabzon
TR	Tunceli
TR	Uşak	Usak
TR	Van
TR	Yalova
TR	Yozgat
TR	Zonguldak Province
TR	Çankırı	Cankiri
TR	Çorum	Corum
TR	İzmir Province	Izmir Province
TR	Şanlıurfa	Sanliurfa
TR	Şırnak	Sirnak
TT	Borough of Arima
TT	Chaguanas
TT	Couva-Tabaquite-Talparo
TT	Diego Martin Regional Corporation
TT	Mayaro
TT	Penal/Debe
TT	Point Fortin
TT	Port of Spain
TT	Princes Town
TT	San Fernando
TT	San Juan/Laventille
TT	Sangre Grande Regional Corporation
TT	Siparia Regional Corporation
TT	Tobago
TT	Tunapuna/Piarco
TV	Funafuti
TV	Nanumanga
TV	Nanumea
TV	Niutao
TV	Nui
TV	Nukufetau
TV	Nukulaelae
TV	Vaitupu
TW	Fukien
TW	Taipei
TW	Taiwan
TW	Takao
TZ	Arusha
TZ	Dar es Salaam Region
TZ	Dodoma
TZ	Geita
TZ	Iringa
TZ	Kagera
TZ	Katavi
TZ	Kigoma
TZ	Kilimanjaro
TZ	Lindi
TZ	Manyara
TZ	Mara
TZ	Mbeya
TZ	Morogoro
TZ	Mtwara
TZ	Mwanza
TZ	Njombe
TZ	Pemba North
TZ	Pemba South
TZ	Pwani
TZ	Rukwa
TZ	Ruvuma
TZ	Shinyanga
TZ	Simiyu
TZ	Singida
TZ	Songwe
TZ	Tabora
TZ	Tanga
TZ	Zanzibar Central/South
TZ	Zanzibar North
TZ	Zanzibar Urban/West
UA	Cherkasy
UA	Chernihiv Oblast
UA	Chernivtsi
UA	Crimea
UA	Dnipropetrovsk
UA	Donetsk
UA	Ivano-Frankivsk
UA	Kharkiv
UA	Kherson
UA	Khmelnytskyi
UA	Kirovohrad
UA	Kyiv City
UA	Kyiv Oblast
UA	Luhansk
UA	Lviv
UA	Mykolaiv
UA	Odesa
UA	Poltava
UA	Rivne Oblast
UA	Sevastopol City
UA	Sumy
UA	Ternopil
UA	Vinnytsia
UA	Volyn
UA	Zakarpattia
UA	Zaporizhzhia
UA	Zhytomyr Oblast
UG	Central Region
UG	Eastern Region
UG	Northern Region
UG	Western Region
UM	Baker Island
UM	Howland Island
UM	Jarvis Island
UM	Johnston Atoll
UM	Kingman Reef
UM	Midway Islands
UM	Navassa Island
UM	Palmyra Atoll
UM	Wake Island
US	Alabama
US	Alaska
US	Arizona
US	Arkansas
US	California
US	Colorado
US	Connecticut
US	Delaware
US	District of Columbia
US	Florida
US	Georgia
US	Hawaii
US	Idaho
US	Illinois
US	Indiana
US	Iowa
US	Kansas
US	Kentucky
US	Louisiana
US	Maine
US	Maryland
US	Massachusetts
US	Michigan
US	Minnesota
US	Mississippi
US	Missouri
US	Montana
US	Nebraska
US	Nevada
US	New Hampshire
US	New Jersey
US	New Mexico
US	New York
US	North Carolina
US	North Dakota
US	Ohio
US	Oklahoma
US	Oregon
US	Pennsylvania
US	Rhode Island
US	South Carolina
US	South Dakota
US	Tennessee
US	Texas
US	Utah
US	Vermont
US	Virginia
US	Washington
US	West Virginia
US	Wisconsin
US	Wyoming
UY	Artigas
UY	Canelones
UY	Cerro Largo
UY	Colonia
UY	Durazno Department
UY	Flores Department
UY	Florida
UY	Lavalleja
UY	Maldonado
UY	Montevideo Department
UY	Paysandú Department	Paysandu Department
UY	Rivera Department
UY	Rocha Department
UY	Río Negro Department	Rio Negro Department
UY	Salto Department
UY	San José Department	San Jose Department
UY	Soriano
UY	Tacuarembó Department	Tacuarembo Department
UY	Treinta y Tres Department
UZ	Andijan Region
UZ	Bukhara
UZ	Fergana
UZ	Jizzakh Region
UZ	Karakalpakstan
UZ	Namangan
UZ	Navoiy Region
UZ	Qashqadaryo
UZ	Samarqand Region
UZ	Sirdaryo Region
UZ	Surxondaryo Region
UZ	Tashkent
UZ	Tashkent Region
UZ	Xorazm Region
VC	Charlotte Parish
VC	Grenadines Parish
VC	Saint Andrew Parish
VC	Saint David Parish
VC	Saint George Parish
VC	Saint Patrick Parish
VE	Amazonas
VE	Anzoátegui	Anzoategui
VE	Apure
VE	Aragua
VE	Barinas
VE	Bolívar	Bolivar
VE	Carabobo
VE	Cojedes
VE	Delta Amacuro
VE	Dependencias Federales
VE	Distrito Federal
VE	Falcón	Falcon
VE	Guárico	Guarico
VE	Lara
VE	Miranda
VE	Monagas
VE	Mérida	Merida
VE	Nueva Esparta
VE	Portuguesa
VE	Sucre
VE	Trujillo
VE	Táchira	Tachira
VE	Vargas
VE	Yaracuy
VE	Zulia
VI	Saint Croix Island
VI	Saint John Island
VI	Saint Thomas Island
VN	An Giang
VN	Bac Ninh
VN	Ca Mau
VN	Can Tho City
VN	Cao Bằng Province	Cao Bang Province
VN	Da Nang City
VN	Dak Lak
VN	Dong Nai
VN	Dong Thap
VN	Gia Lai
VN	Hai Phong
VN	Hanoi
VN	Ho Chi Minh City (HCMC)
VN	Hà Tĩnh Province	Ha Tinh Province
VN	Hưng Yên Province	Hung Yen Province
VN	Khanh Hoa
VN	Lai Châu Province	Lai Chau Province
VN	Lam Dong
VN	Lao Cai
VN	Lạng Sơn Province	Lang Son Province
VN	Nghệ An Province	Nghe An Province
VN	Ninh Binh
VN	Phu Tho
VN	Quang Ngai
VN	Quang Tri
VN	Quảng Ninh	Quang Ninh
VN	Sơn La Province	Son La Province
VN	Tay Ninh
VN	Thai Nguyen
VN	Thanh Hóa Province	Thanh Hoa Province
VN	Thừa Thiên Huế Province	Thua Thien Hue Province
VN	Tuyen Quang
VN	Vinh Long
VN	Điện Biên Province	GJien Bien Province
VU	Malampa
VU	Penama
VU	Sanma
VU	Shefa
VU	Tafea
VU	Torba
WF	Alo
WF	Sigave
WF	Uvea
WS	A'ana
WS	Aiga-i-le-Tai
WS	Atua
WS	Fa'asaleleaga
WS	Gaga'emauga
WS	Gaga'ifomauga
WS	Palauli
WS	Satupa'itea
WS	Tuamasaga
WS	Va'a-o-Fonoti
WS	Vaisigano
XK	Ferizaj
XK	Gjakova
XK	Gjilan
XK	Mitrovica
XK	Pec
XK	Pristina
XK	Prizren
YE	Abyan Governorate
YE	Aden
YE	Al Bayda
YE	Al Hudaydah
YE	Al Jawf
YE	Al Mahrah Governorate
YE	Al Mahwit Governorate
YE	Amanat Alasimah
YE	Aḑ Ḑāli‘	Ad Dali'
YE	Dhamār	Dhamar
YE	Ibb Governorate
YE	Laḩij	Lahij
YE	Ma’rib	Ma'rib
YE	Muhafazat Hadramaout
YE	Omran
YE	Raymah
YE	Sanaa Governorate
YE	Shabwah
YE	Soqatra
YE	Ta‘izz	Ta'izz
YE	Şa‘dah	Sa'dah
YE	Ḩajjah	Hajjah
YT	Acoua
YT	Bandraboua
YT	Bandrele
YT	Bouéni	Boueni
YT	Chiconi
YT	Chirongui
YT	Dembeni
YT	Dzaoudzi
YT	Kani-Kéli	Kani-Keli
YT	Koungou
YT	M'Tsangamouji
YT	Mamoudzou
YT	Mtsamboro
YT	Ouangani
YT	Pamandzi
YT	Sada
YT	Tsingoni
ZA	Eastern Cape
ZA	Free State
ZA	Gauteng
ZA	KwaZulu-Natal
ZA	Limpopo
ZA	Mpumalanga
ZA	North West
ZA	Northern Cape
ZA	Western Cape
ZM	Central Province
ZM	Copperbelt
ZM	Eastern Province
ZM	Luapula Province
ZM	Lusaka Province
ZM	Muchinga
ZM	North-Western
ZM	Northern Province
ZM	Southern Province
ZM	Western Province
ZW	Bulawayo
ZW	Harare
ZW	Manicaland
ZW	Mashonaland Central
ZW	Mashonaland East Province
ZW	Mashonaland West
ZW	Masvingo Province
ZW	Matabeleland North
ZW	Matabeleland South Province
ZW	Midlands Province
`;
