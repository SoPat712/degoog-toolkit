// Finds the English name of a place typed in another language: "mailand", "в лондоне", "нью-йорке", "伦敦". The place
// services find few of these themselves, and none in a Russian or Ukrainian case.
// Store plugins install one by one, so every plugin that uses this file has its own identical copy.

const LANGUAGES = ["en", "de", "es", "fr", "it", "pt", "ru", "uk", "zh"];

// One place a line, in the order of LANGUAGES. An empty column is the English name; "/" separates several names, the
// one to show first. Chinese has the simplified name before the traditional one.
const PLACES = `
Abu Dhabi||Abu Dabi|Abou Dabi||Abu Dhabi/Abu Dabi|Абу-Даби|Абу-Дабі|阿布扎比/阿布達比
Accra||Acra||||Аккра|Аккра|阿克拉
Addis Ababa|Addis Abeba|Adís Abeba|Addis-Abeba|Addis Abeba|Adis Abeba|Аддис-Абеба|Аддис-Абеба|亚的斯亚贝巴
Agadir||||||Агадир|Агадір|阿加迪尔
Aleppo||Alepo|Alep||Alepo|Алеппо|Алеппо|阿勒颇
Alexandria||Alejandría|Alexandrie|Alessandria d'Egitto|Alexandria|Александрия|Александрія|亚历山大/亞歷山大
Algiers|Algier|Argel|Alger|Algeri|Argel|Алжир|Алжир|阿尔及尔/阿爾及爾
Alicante||||||Аликанте|Аліканте|阿利坎特
Almaty||||||Алматы/Алма-Ата|Алмати|阿拉木图/阿拉木圖
Amman||Amán|||Amã|Амман|Амман|安曼
Amsterdam||Ámsterdam|||Amsterdã/Amesterdão|Амстердам|Амстердам|阿姆斯特丹
Anchorage||||||Анкоридж|Анкоридж|安克雷奇
Ankara||||||Анкара|Анкара|安卡拉
Antalya||||Antalya/Adalia|Antália|Анталья/Анталия|Анталія|安塔利亚/安塔利亞
Antwerp|Antwerpen|Amberes|Anvers|Anversa|Antuérpia|Антверпен|Антверпен|安特卫普/安特衛普
Astana||Astaná||||Астана|Астана|阿斯塔纳/阿斯塔納
Asuncion|Asunción|Asunción|Asuncion||Assunção|Асунсьон|Асунсьйон|亚松森/亞松森
Athens|Athen|Atenas|Athènes|Atene|Atenas|Афины|Афіни|雅典
Atlanta||||||Атланта|Атланта|亚特兰大/亞特蘭大
Auckland||||||Окленд|Окленд|奥克兰/奧克蘭
Baghdad|Bagdad|Bagdad|Bagdad||Bagdá/Bagdade|Багдад|Багдад|巴格达/巴格達
Baku||Bakú|Bakou||Baku/Bacu|Баку|Баку|巴库/巴庫
Bali||||||Бали|Балі|巴厘岛/峇里島/巴厘島/巴厘
Bamako||||||Бамако|Бамако|巴马科
Bangkok||||||Бангкок|Бангкок|曼谷
Barcelona|||Barcelone|Barcellona||Барселона|Барселона|巴塞罗那/巴塞隆納/巴塞羅那
Bari||||||Бари|Барі|巴里
Basel||Basilea|Bâle|Basilea|Basileia|Базель|Базель|巴塞尔/巴塞爾
Beijing|Peking/Beijing|Pekín|Pékin|Pechino|Pequim|Пекин|Пекін|北京
Beirut||Beirut|Beyrouth|Beirut|Beirute|Бейрут|Бейрут|贝鲁特/貝魯特
Belfast||||||Белфаст|Белфаст|贝尔法斯特
Belgrade|Belgrad|Belgrado||Belgrado|Belgrado|Белград|Белград|贝尔格莱德/貝爾格勒
Belo Horizonte|||||Belo Horizonte/BH|Белу-Оризонти|Белу-Оризонті|贝洛奥里藏特
Bergamo||Bérgamo|Bergame||Bérgamo|Бергамо|Бергамо|贝加莫
Berlin||Berlín||Berlino|Berlim|Берлин|Берлін|柏林
Bern||Berna|Berne|Berna|Berna|Берн|Берн|伯尔尼/伯恩
Bilbao||||||Бильбао|Більбао|毕尔巴鄂/畢爾包
Birmingham||||||Бирмингем|Бірмінгем|伯明翰
Bishkek|Bischkek|Biskek|Bichkek||Bishkek/Bisqueque|Бишкек|Бішкек|比什凯克
Bogota|Bogotá|Bogotá|Bogota|Bogotà|Bogotá|Богота|Богота|波哥大
Bologna||Bolonia|Bologne||Bolonha|Болонья|Болонья|博洛尼亚/波隆那
Bordeaux||Burdeos|||Bordéus/Bordeaux|Бордо|Бордо|波尔多/波爾多
Boston||||||Бостон|Бостон|波士顿/波士頓
Brasilia|Brasília|Brasilia|Brasilia||Brasília|Бразилиа|Бразиліа|巴西利亚/巴西利亞
Bratislava||||||Братислава|Братислава|布拉迪斯拉发
Bremen||Bremen|Brême|Brema|Bremen|Бремен|Бремен|不来梅/不萊梅
Brisbane||||||Брисбен|Брисбен|布里斯班
Bruges|Brügge|Brujas|||Bruges|Брюгге|Брюгге|布鲁日
Brussels|Brüssel|Bruselas|Bruxelles|Bruxelles|Bruxelas|Брюссель|Брюссель|布鲁塞尔/布魯塞爾
Bucharest|Bukarest|Bucarest|Bucarest|Bucarest|Bucareste|Бухарест|Бухарест|布加勒斯特
Budapest||||||Будапешт|Будапешт|布达佩斯/布達佩斯
Buenos Aires||Buenos Aires/BsAs/Bs As||||Буэнос-Айрес|Буенос-Айрес|布宜诺斯艾利斯/布宜諾斯艾利斯
Busan||Busán|||Busan|Пусан|Пусан|釜山
Cairo|Kairo|El Cairo/Cairo|Le Caire/Caire|Il Cairo/Cairo|Cairo|Каир|Каїр|开罗/開羅
Calgary||||||Калгари|Калгарі|卡尔加里/卡加利
California|Kalifornien||Californie||Califórnia|Калифорния|Каліфорнія|加利福尼亚/加州/加利福尼亞
Cancun|Cancún|Cancún|Cancún|Cancún|Cancún|Канкун|Канкун|坎昆
Cannes||||||Канны|Канни|戛纳/坎城
Cape Town|Kapstadt|Ciudad del Cabo|Le Cap|Città del Capo|Cidade do Cabo|Кейптаун|Кейптаун|开普敦/開普敦
Caracas||||||Каракас|Каракас|加拉加斯
Cardiff||||||Кардифф|Кардіфф|卡迪夫
Cartagena||||||Картахена|Картахена|卡塔赫纳
Casablanca||||||Касабланка|Касабланка|卡萨布兰卡/卡薩布蘭卡
Catania||||||Катания|Катанія|卡塔尼亚
Changsha||||||Чанша|Чанша|长沙/長沙
Chelyabinsk|Tscheljabinsk|Cheliábinsk|Tcheliabinsk|Čeljabinsk/Celjabinsk|Cheliabinsk|Челябинск|Челябінськ|车里雅宾斯克
Chengdu||||||Чэнду|Ченду|成都
Cherkasy|Tscherkassy|Cherkasy|Tcherkassy||Cherkasy|Черкассы|Черкаси|切尔卡瑟
Chernihiv|Tschernihiw|Cherníhiv/Chernígov|Tchernihiv||Chernihiv|Чернигов|Чернігів|切尔尼戈夫
Chernivtsi|Czernowitz/Tscherniwzi|Chernivtsi|Tchernivtsi||Chernivtsi|Черновцы|Чернівці|切尔诺夫策
Chiang Mai||||||Чиангмай|Чіангмай|清迈/清邁
Chicago||||||Чикаго|Чикаго|芝加哥
Chisinau|Chișinău|Chisináu|Chișinău|Chișinău|Chisinau|Кишинев/Кишинёв|Кишинів|基希讷乌
Chongqing||||||Чунцин|Чунцін|重庆/重慶
Cologne|Köln|Colonia|Cologne|Colonia|Colônia/Colónia|Кельн/Кёльн|Кельн|科隆
Colombo||||||Коломбо|Коломбо|科伦坡
Copenhagen|Kopenhagen|Copenhague|Copenhague|Copenaghen|Copenhague/Copenhaga|Копенгаген|Копенгаген|哥本哈根
Cordoba|Córdoba|Córdoba|Cordoue|Cordova|Córdova|Кордова|Кордова|科尔多瓦
Corfu|Korfu|Corfú|Corfou|Corfù|Corfu|Корфу|Корфу|科孚岛
Crete|Kreta|Creta|Crète|Creta|Creta|Крит|Крит|克里特岛/克里特島/克里特
Crimea|Krim/die Krim|Crimea|Crimée|Crimea|Crimeia|Крым|Крим|克里米亚
Curitiba||||||Куритиба|Куритиба|库里蒂巴
Dakar||||||Дакар|Дакар|达喀尔/達卡
Dalian||||||Далянь|Далянь|大连/大連
Dallas||||||Даллас|Даллас|达拉斯/達拉斯
Damascus|Damaskus|Damasco|Damas|Damasco|Damasco|Дамаск|Дамаск|大马士革/大馬士革
Da Nang||||||Дананг|Дананг|岘港/峴港
Delhi||||||Дели|Делі|德里
Denver||||||Денвер|Денвер|丹佛
Detroit||||||Детройт|Детройт|底特律
Dhaka||Daca|Dacca|Dacca|Daca|Дакка|Дакка|达卡
Dnipro||Dnipró||||Днепр/Днипро|Дніпро|第聂伯罗/第聂伯
Doha||||||Доха|Доха|多哈
Donetsk|Donezk||||Donetsk|Донецк|Донецьк|顿涅茨克
Dortmund||||||Дортмунд|Дортмунд|多特蒙德
Dresden||Dresde|Dresde|Dresda|Dresden|Дрезден|Дрезден|德累斯顿/德勒斯登
Dubai||Dubái|Dubaï||Dubai|Дубай|Дубай|迪拜/杜拜
Dublin||Dublín||Dublino|Dublin/Dublim|Дублин|Дублін|都柏林
Dubrovnik||||||Дубровник|Дубровник|杜布罗夫尼克
Dusseldorf|Düsseldorf|Düsseldorf|Düsseldorf|Düsseldorf|Düsseldorf|Дюссельдорф|Дюссельдорф|杜塞尔多夫/杜塞道夫
Edinburgh||Edimburgo|Édimbourg|Edimburgo|Edimburgo|Эдинбург|Единбург|爱丁堡/愛丁堡
England||Inglaterra|Angleterre|Inghilterra|Inglaterra|Англия|Англія|英格兰/英格蘭
Florence|Florenz|Florencia|Florence|Firenze|Florença|Флоренция|Флоренція|佛罗伦萨/佛羅倫斯
Florida|||Floride||Flórida|Флорида|Флорида|佛罗里达/佛羅里達/佛州
Fortaleza||||||Форталеза|Форталеза|福塔莱萨
Frankfurt|Frankfurt/Frankfurt am Main/FFM|Fráncfort/Frankfurt|Francfort|Francoforte|Frankfurt/Francoforte|Франкфурт|Франкфурт|法兰克福/法蘭克福
Fukuoka||||||Фукуока|Фукуока|福冈/福岡
Fuzhou||||||Фучжоу|Фучжоу|福州
Gdansk|Danzig|Gdansk|Gdansk/Dantzig|Danzica|Gdansk|Гданьск|Гданськ|格但斯克
Geneva|Genf|Ginebra|Genève|Ginevra|Genebra|Женева|Женева|日内瓦/日內瓦
Genoa|Genua|Génova|Gênes|Genova|Gênova/Génova|Генуя|Генуя|热那亚/熱那亞
Glasgow||||||Глазго|Глазго|格拉斯哥
Gothenburg|Göteborg|Gotemburgo|Göteborg|Göteborg|Gotemburgo|Гетеборг/Гётеборг|Гетеборг|哥德堡
Granada|||Grenade||Granada|Гранада|Гранада|格拉纳达
Graz||||||Грац|Грац|格拉茨
Guadalajara||||||Гвадалахара|Гвадалахара|瓜达拉哈拉
Guangzhou|Guangzhou/Kanton|Cantón/Guangzhou|Canton/Guangzhou|Canton/Guangzhou|Cantão/Guangzhou|Гуанчжоу|Гуанчжоу|广州/廣州
Guatemala||||||Гватемала|Гватемала|危地马拉
Guayaquil||||||Гуаякиль|Гуаякіль|瓜亚基尔
Guilin||||||Гуйлинь|Гуйлінь|桂林
Haifa|||Haïfa|||Хайфа|Хайфа|海法
Hamburg||Hamburgo|Hambourg|Amburgo|Hamburgo|Гамбург|Гамбург|汉堡/漢堡
Hangzhou||||||Ханчжоу|Ханчжоу|杭州
Hanoi||Hanói|Hanoï||Hanói|Ханой|Ханой|河内/河內
Hanover|Hannover|Hannover/Hanóver|Hanovre||Hanôver/Hannover|Ганновер|Ганновер|汉诺威/漢諾威
Harbin||||||Харбин|Харбін|哈尔滨/哈爾濱
Havana|Havanna|La Habana/Habana|La Havane/Havane|L'Avana/Avana|Havana|Гавана|Гавана|哈瓦那
Hawaii||Hawái|Hawaï|Hawaii/Hawai|Havaí/Havai|Гавайи|Гаваї|夏威夷
Helsinki||||Helsinki|Helsinque/Helsínquia|Хельсинки|Гельсінкі|赫尔辛基/赫爾辛基
Hiroshima|||||Hiroshima|Хиросима|Хіросіма|广岛/廣島
Ho Chi Minh City|Ho-Chi-Minh-Stadt|Ciudad Ho Chi Minh|Hô Chi Minh-Ville|Ho Chi Minh|Cidade de Ho Chi Minh|Хошимин|Хошимін|胡志明市
Hong Kong|Hongkong||||Hong Kong|Гонконг|Гонконг|香港
Honolulu||||||Гонолулу|Гонолулу|檀香山/火奴鲁鲁
Houston||||||Хьюстон|Г'юстон/Х'юстон|休斯敦/休士頓
Hurghada||||||Хургада|Хургада|赫尔格达
Ibiza||||||Ибица|Ібіца|伊维萨岛
Innsbruck||||||Инсбрук|Інсбрук|因斯布鲁克
Irkutsk||||||Иркутск|Іркутськ|伊尔库茨克
Istanbul||Estambul|||Istambul|Стамбул|Стамбул|伊斯坦布尔/伊斯坦堡
Ivano-Frankivsk||||||Ивано-Франковск|Івано-Франківськ/Франківськ|伊万诺-弗兰科夫斯克
Izmir||Esmirna||Smirne|Esmirna|Измир|Ізмір|伊兹密尔
Jakarta||Yakarta|||Jacarta|Джакарта|Джакарта|雅加达/雅加達
Jeddah|Dschidda|Yeda|Djeddah|Gedda|Jidá|Джидда|Джидда|吉达
Jerusalem||Jerusalén|Jérusalem|Gerusalemme|Jerusalém|Иерусалим|Єрусалим|耶路撒冷
Johannesburg||Johannesburgo|||Joanesburgo|Йоханнесбург|Йоганнесбург|约翰内斯堡/約翰尼斯堡
Kabul|||Kaboul||Cabul|Кабул|Кабул|喀布尔
Kaliningrad||Kaliningrado|||Kaliningrado|Калининград|Калінінград|加里宁格勒
Kaohsiung||||||Гаосюн|Гаосюн|高雄
Karachi|Karatschi||||Karachi/Carachi|Карачи|Карачі|卡拉奇
Kathmandu||Katmandú|Katmandou||Catmandu|Катманду|Катманду|加德满都/加德滿都
Kazan|Kasan|Kazán|Kazan|Kazan|Cazã|Казань|Казань|喀山
Khabarovsk|Chabarowsk||||Khabarovsk|Хабаровск|Хабаровськ|哈巴罗夫斯克/伯力
Kharkiv|Charkiw/Charkow|Járkov/Járkiv|Kharkiv||Kharkiv/Carcóvia|Харьков|Харків|哈尔科夫/哈爾科夫
Kherson|Cherson|Jersón|Kherson||Kherson|Херсон|Херсон|赫尔松
Khmelnytskyi|Chmelnyzkyj|||||Хмельницкий|Хмельницький|赫梅利尼茨基
Kobe||||||Кобе|Кобе|神户/神戶
Krakow|Krakau|Cracovia|Cracovie|Cracovia|Cracóvia|Краков|Краків|克拉科夫
Krasnodar||||||Краснодар|Краснодар|克拉斯诺达尔
Krasnoyarsk|Krasnojarsk|Krasnoyarsk|Krasnoïarsk||Krasnoyarsk|Красноярск|Красноярськ|克拉斯诺亚尔斯克
Kryvyi Rih|Krywyj Rih|||||Кривой Рог|Кривий Ріг/Кривому Розі|克里沃罗格
Kuala Lumpur||||||Куала-Лумпур|Куала-Лумпур|吉隆坡
Kunming||||||Куньмин|Куньмін|昆明
Kyiv|Kiew/Kyjiw/Kiev|Kiev/Kyiv|Kiev/Kyiv|Kiev/Kyiv|Kiev/Kyiv/Quieve|Киев|Київ|基辅/基輔
Kyoto||Kioto|||Quioto/Kyoto|Киото|Кіото|京都
La Paz||||||Ла-Пас|Ла-Пас|拉巴斯
Lagos||||||Лагос|Лагос|拉各斯
Las Palmas||||||Лас-Пальмас|Лас-Пальмас|拉斯帕尔马斯
Las Vegas||||||Лас-Вегас|Лас-Вегас|拉斯维加斯/拉斯維加斯
Lausanne||Lausana||Losanna|Lausana|Лозанна|Лозанна|洛桑
Leipzig||||Lipsia||Лейпциг|Лейпциг|莱比锡/萊比錫
Lhasa||||||Лхаса|Лхаса|拉萨/拉薩
Lijiang||||||Лицзян|Ліцзян|丽江/麗江
Lille||||Lilla||Лилль|Лілль|里尔
Lima||||||Лима|Ліма|利马/利馬
Lisbon|Lissabon|Lisboa|Lisbonne|Lisbona|Lisboa|Лиссабон|Лісабон|里斯本
Liverpool||||||Ливерпуль|Ліверпуль|利物浦
Ljubljana||Liubliana|||Liubliana|Любляна|Любляна|卢布尔雅那
Lodz||||||Лодзь|Лодзь|罗兹
London||Londres|Londres|Londra|Londres|Лондон|Лондон|伦敦/倫敦
Los Angeles||Los Ángeles||||Лос-Анджелес|Лос-Анджелес|洛杉矶/洛杉磯
Luanda||||||Луанда|Луанда|罗安达
Lucerne|Luzern|Lucerna||Lucerna|Lucerna|Люцерн|Люцерн|卢塞恩/琉森
Lutsk|Luzk|||||Луцк|Луцьк|卢茨克
Lviv|Lemberg/Lwiw|Leópolis/Lviv|Lviv|Leopoli/Lviv|Lviv|Львов|Львів|利沃夫/利維夫
Lyon||||Lione|Lyon/Lião|Лион|Ліон|里昂
Macau|Macau/Macao|Macao|Macao|Macao|Macau|Макао|Макао|澳门/澳門
Madeira||||Madeira/Madera||Мадейра|Мадейра|马德拉
Madrid||||||Мадрид|Мадрид|马德里/馬德里
Malaga|Málaga|Málaga|Malaga|Malaga|Málaga|Малага|Малага|马拉加
Mallorca||Mallorca/Palma de Mallorca|Majorque|Maiorca|Maiorca|Майорка/Мальорка|Майорка|马略卡
Manaus||||||Манаус|Манаус|马瑙斯
Manchester||||||Манчестер|Манчестер|曼彻斯特/曼徹斯特
Manila||||||Манила|Маніла|马尼拉/馬尼拉
Maputo||||||Мапуту|Мапуту|马普托
Marrakech|Marrakesch|Marrakech|Marrakech||Marraquexe/Marrakech|Марракеш|Марракеш|马拉喀什
Marseille||Marsella||Marsiglia|Marselha|Марсель|Марсель|马赛/馬賽
Mecca|Mekka|La Meca/Meca|La Mecque/Mecque|La Mecca|Meca|Мекка|Мекка|麦加
Medellin|Medellín|Medellín|Medellín|Medellín|Medellín|Медельин|Медельїн|麦德林
Melbourne||||||Мельбурн|Мельбурн|墨尔本/墨爾本
Mexico City|Mexiko-Stadt/Mexiko-City/Mexico City|Ciudad de México/CDMX/México DF|Mexico|Città del Messico|Cidade do México|Мехико|Мехіко|墨西哥城
Miami||||||Майами|Маямі|迈阿密/邁阿密
Milan|Mailand|Milán|Milan|Milano|Milão|Милан|Мілан|米兰/米蘭
Minsk||||||Минск|Мінськ|明斯克
Monaco||Mónaco||Principato di Monaco|Mônaco/Mónaco|Монако|Монако|摩纳哥
Monterrey||||||Монтеррей|Монтеррей|蒙特雷
Montevideo||||||Монтевидео|Монтевідео|蒙得维的亚
Montreal||Montreal|Montréal||Montreal|Монреаль|Монреаль|蒙特利尔/蒙特婁
Moscow|Moskau|Moscú|Moscou|Mosca|Moscou/Moscovo|Москва/Мск|Москва|莫斯科
Mumbai|||||Mumbai/Bombaim|Мумбаи/Мумбай/Бомбей|Мумбаї|孟买/孟買
Munich|München|Múnich|Munich|Monaco di Baviera|Munique|Мюнхен|Мюнхен|慕尼黑
Murmansk||||||Мурманск|Мурманськ|摩尔曼斯克
Mykolaiv|Mykolajiw|Mikolaiv||||Николаев|Миколаїв|尼古拉耶夫
Nagoya||||||Нагоя|Нагоя|名古屋
Nairobi||||||Найроби|Найробі|内罗毕/奈洛比
Nanjing||||||Нанкин|Нанкін|南京
Nantes||||||Нант|Нант|南特
Naples|Neapel|Nápoles|Naples|Napoli|Nápoles|Неаполь|Неаполь|那不勒斯/拿坡里
New Delhi|Neu-Delhi|Nueva Delhi|New Delhi|Nuova Delhi|Nova Délhi/Nova Deli|Нью-Дели|Нью-Делі|新德里
New Orleans||Nueva Orleans|La Nouvelle-Orléans||Nova Orleans|Новый Орлеан|Новий Орлеан|新奥尔良
New York|New York/NYC/New York City|Nueva York/NYC|New York/NYC|New York/NYC|Nova York/Nova Iorque/NYC|Нью-Йорк/Ньюйорк|Нью-Йорк/Ньюйорк|纽约/紐約
Nice|Nizza|Niza||Nizza|Nice|Ницца|Ніцца|尼斯
Nizhny Novgorod|Nischni Nowgorod||||Nizhny Novgorod|Нижний Новгород|Нижній Новгород|下诺夫哥罗德
Novosibirsk|Nowosibirsk||Novossibirsk||Novosibirsk|Новосибирск/Новосиб/Нск|Новосибірськ|新西伯利亚
Nuremberg|Nürnberg|Núremberg||Norimberga|Nuremberga|Нюрнберг|Нюрнберг|纽伦堡/紐倫堡
Odesa|Odessa|Odesa/Odessa|Odessa|Odessa|Odessa|Одесса|Одеса|敖德萨/敖德薩
Okinawa||||||Окинава|Окінава|冲绳/沖繩
Omsk||||||Омск|Омськ|鄂木斯克
Orlando||||||Орландо|Орландо|奥兰多/奧蘭多
Osaka||||||Осака|Осака|大阪
Oslo||||||Осло|Осло|奥斯陆/奧斯陸
Ottawa||||||Оттава|Оттава|渥太华/渥太華
Palermo|||Palerme|||Палермо|Палермо|巴勒莫
Panama City|Panama-Stadt|Ciudad de Panamá|Panama City|Panama City|Cidade do Panamá|Панама-Сити|Панама-Сіті|巴拿马城
Paris||París||Parigi||Париж|Париж|巴黎
Pattaya||||||Паттайя|Паттайя|芭提雅/芭達雅
Perm||||||Пермь|Перм|彼尔姆
Perth||||||Перт|Перт|珀斯/伯斯
Philadelphia||Filadelfia|Philadelphie|Filadelfia|Filadélfia|Филадельфия|Філадельфія|费城/費城
Phnom Penh||Nom Pen||||Пномпень|Пномпень|金边/金邊
Phoenix||||||Финикс|Фінікс|凤凰城/鳳凰城
Phuket||||||Пхукет|Пхукет|普吉岛/普吉島/普吉
Pisa|||Pise|||Пиза|Піза|比萨/比薩
Podgorica||||||Подгорица|Подгориця|波德戈里察
Poltava|Poltawa|||||Полтава|Полтава|波尔塔瓦
Porto||Oporto||||Порту|Порту|波尔图/波多
Porto Alegre||||||Порту-Алегри|Порту-Алегрі|阿雷格里港
Poznan|Posen|||||Познань|Познань|波兹南
Prague|Prag|Praga||Praga|Praga|Прага|Прага|布拉格
Pristina||||||Приштина|Приштина|普里什蒂纳
Pyongyang|Pjöngjang|Pionyang|Pyongyang||Pyongyang|Пхеньян|Пхеньян|平壤
Qingdao||||||Циндао|Циндао|青岛/青島
Quebec|Québec|Quebec|Québec|Québec|Quebec|Квебек|Квебек|魁北克
Quito||||||Кито|Кіто|基多
Rabat||||||Рабат|Рабат|拉巴特
Recife||||||Ресифи|Ресіфі|累西腓
Reykjavik||Reikiavik||Reykjavík|Reykjavik/Reiquiavique|Рейкьявик|Рейк'явік|雷克雅未克
Rhodes|Rhodos|Rodas||Rodi|Rodes|Родос|Родос|罗得岛
Riga||||||Рига|Рига|里加
Rimini||Rímini||||Римини|Ріміні|里米尼
Rio de Janeiro||Río de Janeiro|||Rio de Janeiro/Rio/RJ|Рио-де-Жанейро|Ріо-де-Жанейро|里约热内卢/里約熱內盧/里约
Rivne|Riwne|||||Ровно|Рівне|罗夫诺
Riyadh|Riad|Riad|Riyad|Riad|Riad/Riade|Эр-Рияд|Ер-Ріяд|利雅得
Rome|Rom|Roma||Roma|Roma|Рим|Рим|罗马/羅馬
Rostov-on-Don|Rostow am Don|Rostov del Don|Rostov-sur-le-Don|Rostov sul Don|Rostov do Don|Ростов-на-Дону/Ростов|Ростов-на-Дону|顿河畔罗斯托夫
Rotterdam||Róterdam|||Roterdã/Roterdão|Роттердам|Роттердам|鹿特丹
Saint Petersburg|Sankt Petersburg/St. Petersburg|San Petersburgo|Saint-Pétersbourg|San Pietroburgo|São Petersburgo|Санкт-Петербург/Петербург/Питер/СПб|Санкт-Петербург/Петербург/Пітер|圣彼得堡/聖彼得堡
Salvador||||||Салвадор|Салвадор|萨尔瓦多
Salzburg||Salzburgo|Salzbourg|Salisburgo|Salzburgo|Зальцбург|Зальцбург|萨尔茨堡/薩爾斯堡
Samara||||||Самара|Самара|萨马拉
Samarkand||Samarcanda|Samarcande|Samarcanda|Samarcanda|Самарканд|Самарканд|撒马尔罕
San Diego||||||Сан-Диего|Сан-Дієго|圣地亚哥/聖地牙哥
San Francisco||||||Сан-Франциско|Сан-Франциско|旧金山/舊金山/三藩市
San Jose Costa Rica|San José|San José|San José|San José|San José|Сан-Хосе Коста-Рика|Сан-Хосе Коста-Ріка|圣何塞哥斯达黎加
San Salvador||||||Сан-Сальвадор|Сан-Сальвадор|圣萨尔瓦多
Santiago|Santiago de Chile|Santiago de Chile/Santiago|Santiago du Chili|Santiago del Cile|Santiago do Chile|Сантьяго|Сантьяго|圣地亚哥德智利
Santo Domingo|||Saint-Domingue||São Domingos|Санто-Доминго|Санто-Домінго|圣多明各
Santorini||Santorini||||Санторини|Санторіні|圣托里尼/聖托里尼
Sanya||||||Санья|Санья|三亚/三亞
Sao Paulo|São Paulo|São Paulo|São Paulo|San Paolo|São Paulo/Sampa|Сан-Паулу|Сан-Паулу|圣保罗/聖保羅
Sapporo||||||Саппоро|Саппоро|札幌
Sarajevo||||||Сараево|Сараєво|萨拉热窝/塞拉耶佛
Sardinia|Sardinien|Cerdeña|Sardaigne|Sardegna|Sardenha|Сардиния|Сардинія|撒丁岛
Scotland|Schottland|Escocia|Écosse|Scozia|Escócia|Шотландия|Шотландія|苏格兰/蘇格蘭
Seattle||||||Сиэтл|Сіетл|西雅图/西雅圖
Seoul||Seúl|Séoul|Seul|Seul|Сеул|Сеул|首尔/首爾
Seville|Sevilla|Sevilla|Séville|Siviglia|Sevilha|Севилья|Севілья|塞维利亚/塞維亞
Shanghai|||Shanghai/Shanghaï||Xangai|Шанхай|Шанхай|上海
Sharm El Sheikh|Scharm El-Scheich|Sharm el Sheij|Charm el-Cheikh||Sharm el-Sheikh|Шарм-эш-Шейх|Шарм-еш-Шейх|沙姆沙伊赫
Shenyang||||||Шэньян|Шеньян|沈阳/瀋陽
Shenzhen||||||Шэньчжэнь|Шеньчжень|深圳
Sicily|Sizilien|Sicilia|Sicile|Sicilia|Sicília|Сицилия|Сицилія|西西里/西西里岛
Skopje||||||Скопье|Скоп'є|斯科普里
Sochi|Sotschi||Sotchi|Soči/Soci|Sochi|Сочи|Сочі|索契
Sofia||Sofía|||Sófia|София|Софія|索非亚/索非亞
Split||||||Сплит|Спліт|斯普利特
Stockholm||Estocolmo||Stoccolma|Estocolmo|Стокгольм|Стокгольм|斯德哥尔摩/斯德哥爾摩
Strasbourg|Straßburg|Estrasburgo||Strasburgo|Estrasburgo|Страсбург|Страсбург|斯特拉斯堡
Stuttgart||||Stoccarda|Estugarda/Stuttgart|Штутгарт|Штутгарт|斯图加特
Sumy|Sumy|Sumy|Soumy|Sumy|Sumy|Сумы|Суми|苏梅
Suzhou||||||Сучжоу|Сучжоу|苏州/蘇州
Sydney||Sídney||||Сидней|Сідней|悉尼/雪梨
Taichung||||||Тайчжун|Тайчжун|台中/臺中
Tainan||||||Тайнань|Тайнань|台南/臺南
Taipei|Taipeh|Taipéi|Taipei|Taipei|Taipé/Taipei|Тайбэй|Тайбей|台北/臺北
Tallinn||Tallin|||Tallinn/Talim|Таллин/Таллинн|Таллінн|塔林
Tashkent|Taschkent|Taskent|Tachkent||Tashkent/Tasquente|Ташкент|Ташкент|塔什干
Tbilisi|Tiflis|Tiflis|Tbilissi||Tbilisi|Тбилиси|Тбілісі|第比利斯
Tehran|Teheran|Teherán|Téhéran|Teheran|Teerã/Teerão|Тегеран|Тегеран|德黑兰/德黑蘭
Tel Aviv|||Tel-Aviv||Tel Aviv|Тель-Авив|Тель-Авів|特拉维夫/特拉維夫
Tenerife|Teneriffa|Tenerife|Ténériffe|Tenerife|Tenerife|Тенерифе|Тенеріфе|特内里费
Ternopil|Ternopil||||Ternopil|Тернополь|Тернопіль|捷尔诺波尔
Texas||Texas/Tejas||||Техас|Техас|得克萨斯/德克萨斯/德州
The Hague|Den Haag|La Haya/Haya|La Haye/Haye|L'Aia/Aia|Haia|Гаага|Гаага|海牙
Thessaloniki||Salónica|Thessalonique|Salonicco|Salónica/Tessalônica|Салоники|Салоніки|塞萨洛尼基
Tianjin||||||Тяньцзинь|Тяньцзінь|天津
Tirana||||||Тирана|Тирана|地拉那
Tokyo|Tokio|Tokio|||Tóquio|Токио|Токіо|东京/東京
Toronto||||||Торонто|Торонто|多伦多/多倫多
Toulouse||||Tolosa||Тулуза|Тулуза|图卢兹
Tunis||Túnez||Tunisi|Túnis|Тунис|Туніс|突尼斯市
Turin||Turín||Torino|Turim|Турин|Турин|都灵/都靈
Tyumen|Tjumen||||Tiumen|Тюмень|Тюмень|秋明
Ufa||||||Уфа|Уфа|乌法
Ulaanbaatar|Ulan-Bator|Ulán Bator|Oulan-Bator|Ulan Bator|Ulan Bator|Улан-Батор|Улан-Батор|乌兰巴托
Urumqi||||||Урумчи|Урумчі|乌鲁木齐/烏魯木齊
Uzhhorod|Uschhorod|||||Ужгород|Ужгород|乌日霍罗德
Valencia|||Valence|Valencia|Valência/Valencia|Валенсия|Валенсія|瓦伦西亚/瓦倫西亞
Vancouver||||||Ванкувер|Ванкувер|温哥华/溫哥華
Varna|Warna|||||Варна|Варна|瓦尔纳
Venice|Venedig|Venecia|Venise|Venezia|Veneza|Венеция|Венеція|威尼斯
Verona|||Vérone|||Верона|Верона|维罗纳
Vienna|Wien|Viena|Vienne||Viena|Вена|Відень/Відні/Відня|维也纳/維也納
Vilnius||Vilna||Vilnius|Vilnius|Вильнюс|Вільнюс|维尔纽斯
Vinnytsia|Winnyzja|||||Винница|Вінниця|文尼察
Vladivostok|Wladiwostok||||Vladivostok|Владивосток|Владивосток|符拉迪沃斯托克/海参崴
Volgograd|Wolgograd|Volgogrado|||Volgogrado|Волгоград|Волгоград|伏尔加格勒
Voronezh|Woronesch|Vorónezh|Voronej||Voronej|Воронеж|Воронеж|沃罗涅日
Wales||Gales/País de Gales|Pays de Galles|Galles|País de Gales|Уэльс|Вельс/Уельс|威尔士/威爾斯
Warsaw|Warschau|Varsovia|Varsovie|Varsavia|Varsóvia|Варшава|Варшава|华沙/華沙
Washington DC|Washington|Washington|Washington|Washington|Washington|Вашингтон|Вашингтон|华盛顿/華盛頓
Wellington||||||Веллингтон|Веллінгтон|惠灵顿/威靈頓
Wroclaw|Breslau|Breslavia|Wroclaw|Breslavia|Wroclaw/Breslávia|Вроцлав|Вроцлав|弗罗茨瓦夫
Wuhan||||||Ухань|Ухань|武汉/武漢
Xi'an||||||Сиань|Сіань|西安
Xiamen||||||Сямынь|Сямень|厦门/廈門
Yalta|Jalta|||||Ялта|Ялта|雅尔塔
Yekaterinburg|Jekaterinburg|Ekaterimburgo|Ekaterinbourg/Iekaterinbourg|Ekaterinburg|Ecaterimburgo|Екатеринбург/Екб|Єкатеринбург|叶卡捷琳堡
Yerevan|Jerewan|Ereván|Erevan|Erevan/Yerevan|Erevan|Ереван|Єреван|埃里温
Yokohama||||||Иокогама/Йокогама|Йокогама|横滨/橫濱
Zagreb|||||Zagreb/Zagrebe|Загреб|Загреб|萨格勒布
Zanzibar|Sansibar|Zanzíbar||||Занзибар|Занзібар|桑给巴尔
Zaporizhzhia|Saporischschja|Zaporiyia|Zaporijjia|||Запорожье|Запоріжжя|扎波罗热
Zhengzhou||||||Чжэнчжоу|Чженчжоу|郑州/鄭州
Zhuhai||||||Чжухай|Чжухай|珠海
Zhytomyr|Schytomyr|||||Житомир|Житомир|日托米尔
Zurich|Zürich|Zúrich|Zurich|Zurigo|Zurique|Цюрих|Цюрих|苏黎世/蘇黎世
`;

// Large towns with one name in every language of the Latin script.
const TOWNS = `
Murcia, Zaragoza, Gijón, Oviedo, Santander, Pamplona, Vigo, A Coruña, Cádiz, Almería, Huelva, Salamanca,
Valladolid, Burgos, Badajoz, Toledo, Albacete, Tarragona, Girona, Lleida, Logroño, Marbella, Benidorm,
San Sebastián, Santiago de Compostela, Puebla, Oaxaca, Querétaro, Mérida, Toluca, Veracruz, Chihuahua,
Hermosillo, Culiacán, Mazatlán, Acapulco, Puerto Vallarta, Morelia, Saltillo, Torreón, Ciudad Juárez, Tijuana,
Mexicali, Cuernavaca, Pachuca, Xalapa, Villahermosa, Aguascalientes, San Luis Potosí, Tampico, Tulum,
Playa del Carmen, Cali, Barranquilla, Bucaramanga, Manizales, Santa Marta, Mendoza, Mar del Plata, Neuquén,
Bariloche, Ushuaia, Rosario, Valparaíso, Viña del Mar, Antofagasta, Temuco, Arequipa, Cusco, Piura, Cochabamba,
San Pedro Sula, Maracaibo, Braga, Coimbra, Aveiro, Évora, Funchal, Setúbal, Florianópolis, Goiânia, Campinas,
João Pessoa, Maceió, Cuiabá, Campo Grande, São Luís, Teresina, Aracaju, Joinville, Londrina, Ribeirão Preto,
Uberlândia, Niterói
`;

const COUNTRIES = "AD AE AF AL AM AO AR AT AU AZ BA BB BD BE BF BG BH BI BJ BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ DE DJ DK DO DZ EC EE EG ER ES ET FI FJ FR GA GB GE GH GL GM GN GQ GR GT GY HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE KG KH KM KP KR KW KZ LA LB LI LK LR LS LT LU LV LY MA MC MD ME MG MK ML MM MN MR MT MU MV MW MX MY MZ NA NE NG NI NL NO NP NZ OM PA PE PG PH PK PL PR PS PT PY QA RE RO RS RU RW SA SC SD SE SG SI SK SL SN SO SR SS SV SY SZ TD TG TH TJ TL TM TN TR TT TW TZ UA UG US UY UZ VE VN XK YE ZA ZM ZW".split(" ");
// The names the English searches use, where the standard one is long or rare.
const COUNTRY_SEARCHES = { AE: "uae", BA: "bosnia and herzegovina", CD: "democratic republic of the congo", CG: "republic of the congo", CI: "ivory coast", GB: "uk", MM: "myanmar", PS: "palestine", TR: "turkey", TT: "trinidad and tobago", US: "usa" };
// Everyday names the standard list doesn't have. Lower case is enough: the card shows the standard name.
const COUNTRY_NAMES = {
  AE: ["vae", "vereinigten arabischen emiraten", "arabischen emiraten", "arabische emirate", "eau", "emirati arabi", "emirati", "emiratos árabes", "emiratos", "émirats arabes unis", "emirados árabes", "emirados", "эмираты", "арабские эмираты", "оаэ", "оае", "емірати", "阿联酋", "阿聯"],
  AU: ["澳洲"],
  BY: ["weißrussland", "bielorussia", "bielorrusia", "biélorussie", "bielorrússia", "белоруссия", "білорусь", "白俄罗斯"],
  CV: ["kapverden"],
  CN: ["вр китай", "кнр"],
  CZ: ["tschechei", "tschechische republik", "tschechischen republik", "república checa", "république tchèque", "repubblica ceca", "чехия"],
  DO: ["dominikanische republik", "dominikanischen republik", "доминикана", "домінікана", "多米尼加"],
  GB: ["gb", "vereinigten königreich", "großbritannien", "grossbritannien", "england und wales", "grande-bretagne", "royaume uni", "gran bretaña", "gran bretagna", "grã-bretanha", "британия", "британія", "英国", "英國"],
  GE: ["грузия", "грузія"],
  KP: ["corea del norte", "coreia do norte", "corea del nord", "corée du nord", "северная корея", "кндр", "північна корея", "朝鲜", "北韩", "北韓"],
  KR: ["korea", "corea", "corée", "coreia", "corea del sur", "coreia do sul", "corea del sud", "корея", "южная корея", "південна корея", "韩国", "韓國", "南韓"],
  MU: ["île maurice", "isla mauricio", "ilhas maurício", "маврикий"],
  MD: ["moldawien", "moldavia", "moldavie", "moldávia", "молдавия", "молдавія"],
  MM: ["burma", "birma", "birmanie", "birmania", "бирма", "бірма", "缅甸"],
  MV: ["malediven", "maldives", "мальдивы", "мальдиви", "马尔代夫", "馬爾地夫"],
  NL: ["holland", "niederlanden", "holanda", "hollande", "olanda", "голландия", "голландія", "荷兰", "荷蘭"],
  NZ: ["紐西蘭", "新西兰"],
  RU: ["russland", "российская федерация", "рф", "росія", "俄国"],
  SA: ["沙特", "沙烏地"],
  SY: ["叙利亚"],
  TH: ["таиланд", "тайланд", "таїланд"],
  TR: ["turkei", "turquia", "turchia", "turquie", "turquía", "турция", "туреччина", "土耳其"],
  US: ["usa", "us", "u.s.a.", "amerika", "vereinigte staaten von amerika", "vereinigten staaten", "vereinigten staaten von amerika", "die usa", "eeuu", "ee.uu.", "ee uu", "eua", "e.u.a.", "états-unis", "états-unis d'amérique", "stati uniti", "stati uniti d'america", "estados unidos", "estados unidos da américa", "сша", "америка", "штаты", "штати", "соединенные штаты америки", "сполучені штати америки", "美国", "美國"],
  VN: ["越南"],
  ZA: ["юар", "пар", "південна африка", "южная африка", "南非"],
};
// Regions that are written in their own way in Taiwan and Hong Kong, Portugal and Latin America.
const LOCALES = { en: ["en"], es: ["es", "es-419"], pt: ["pt", "pt-PT"], zh: ["zh-Hans", "zh-Hant", "zh-Hant-HK"] };

const letters = (value) => String(value || "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/ß/g, "ss");
const placeKey = (value) => letters(value).replace(/[\s'’ʼ`".,;:!?()\-‐‑–—。，、？！]+/g, " ").trim();
const languageOf = (locale) => String(locale || "en").toLowerCase().split(/[-_]/)[0];

function regionNames(locale) {
  try {
    const names = new Intl.DisplayNames([locale], { type: "region", fallback: "none" });
    return (code) => names.of(code) || "";
  } catch {
    return () => "";
  }
}

const townRows = () => [...PLACES.trim().split("\n"), ...TOWNS.trim().split(/,\s+/)];
const rowOf = (search) => townRows().find((row) => row.split("|", 1)[0].toLowerCase() === search);
const inEnglish = (names) => (code) => COUNTRY_SEARCHES[code] || names(code).toLowerCase();

// Every name a language has for the places here: add(name, its English name, is it a town?). Nothing of it is kept,
// because the phrase reader keeps what it needs.
function eachName(lang, add) {
  const position = Math.max(0, LANGUAGES.indexOf(lang));
  const rows = townRows().map((row) => row.split("|"));
  const towns = new Set(rows.map(([name]) => name.toLowerCase()));
  for (const columns of rows) {
    for (const name of (columns[position] || columns[0]).split("/")) add(name, columns[0].toLowerCase(), true);
  }
  const countrySearch = inEnglish(regionNames("en"));
  const local = (LOCALES[lang] || [lang]).map(regionNames);
  for (const code of COUNTRIES) {
    const search = countrySearch(code);
    if (!search) continue;
    for (const nameOf of local) add(nameOf(code), search, towns.has(search));
    if (lang === "en") add(search, search, towns.has(search));
    else for (const name of COUNTRY_NAMES[code] || []) add(name, search, towns.has(search));
  }
}

// What a typed name means, made for a language when a search first has a name between its words.
const lookups = new Map();
function lookup(lang) {
  if (!lookups.has(lang)) {
    const names = new Map();
    const add = (name, search) => {
      const key = placeKey(name);
      if (key.length > 1 && !names.has(key)) names.set(key, search);
    };
    eachName(lang, add);
    // People also type a place's English name into a sentence of their own language.
    if (lang !== "en") eachName("en", add);
    lookups.set(lang, names);
  }
  return lookups.get(lang);
}

// No Russian or Ukrainian word ends like this: "химкы", "рижя", "ригь".
const NO_WORD_RE = /(?:[гкхжчшщ]ы|[гкхжчшщ]я|[гкхаеиоуыэюяіїє]ь)$/u;
// What a word in a Russian or Ukrainian case can be in the dictionary form, likeliest first: "москве" is "москва".
// Most guesses are no word at all; only one that names a place is used.
const CASE_ENDINGS = {
  ru: [
    ["ии", ["ия"]], ["ию", ["ия"]], ["ией", ["ия"]], ["ая", ["ая"]], ["ую", ["ая"]],
    ["ой", ["ая", "а", "ое"]], ["ей", ["яя", "я"]], ["ом", ["", "ый", "ий", "ое", "ой"]], ["ем", ["", "ь", "ий", "ее"]], ["ью", ["ь"]],
    ["ого", ["ый", "ий", "ое", "ой"]], ["его", ["ий", "ее"]], ["ых", ["ые"]], ["их", ["ие"]],
    ["ах", ["ы", "и", "а"]], ["ях", ["и", "я"]],
    ["ье", ["ье", "ья"]], ["ае", ["ай", "ая"]], ["ее", ["ей", "ея"]], ["уе", ["уй", "уя"]],
    ["ле", ["ль", "л", "ла", "ля", "ло"]], ["ве", ["в", "ва", "во"]], ["не", ["н", "на", "нь", "но", "ня"]],
    ["рге", ["рг"]], ["ге", ["га", "г"]], ["ке", ["к", "ка"]], ["хе", ["х", "ха"]], ["е", ["", "а", "ь", "о", "я"]], ["и", ["ь", "а", "я", "ы"]], ["ы", ["а", "ы"]],
    ["у", ["а", ""]], ["ю", ["я", "ь", "й"]], ["а", ["", "о"]], ["я", ["ь", "й"]],
  ],
  uk: [
    ["еві", ["їв", "ів", "ев"]], ["єві", ["їв", "єв"]], ["ові", ["ів", "ов", "ове"]], ["єва", ["їв", "єв"]], ["ова", ["ів", "ов", "ова"]],
    ["полі", ["піль", "поль"]], ["поля", ["піль", "поль"]], ["жжі", ["жжя"]], ["ії", ["ія"]], ["ію", ["ія"]], ["ією", ["ія"]],
    ["ій", ["а", "я"]], ["ому", ["ий", "ій", "е"]], ["ього", ["ій"]], ["ого", ["ий", "ій", "е"]], ["их", ["і"]],
    ["ах", ["и", "а"]], ["ях", ["і", "ї", "я"]],
    ["вці", ["вець", "вця"]], ["ці", ["ця", "ка", "ць"]], ["зі", ["га", "за", "зь"]], ["сі", ["с", "са", "ха", "сь"]], ["ні", ["н", "на", "нь", "ня"]], ["лі", ["ль", "л", "ла", "ля"]],
    ["ї", ["я", "й"]], ["і", ["", "а", "ь", "о", "я"]], ["и", ["а", "ь"]],
    ["ців", ["ці"]], ["ою", ["а"]], ["ею", ["я", "а"]], ["ом", ["", "о"]], ["ем", ["", "ь", "е"]], ["єм", ["й"]],
    ["ю", ["я", "й", "ь"]], ["у", ["", "а", "о"]], ["а", ["", "о"]], ["я", ["ь", "й"]],
  ],
};
const INFLECTED_RE = { ru: /(?:[еиую]|[аяы]х|их|ом|ем|ой|ей)$/u, uk: /(?:[іїую]|[аяи]х|ому|ій)$/u };

function wordForms(word, lang) {
  const found = [];
  for (const [ending, nominatives] of CASE_ENDINGS[lang]) {
    // What is left has to be a word still: "оше" and "ухе" are no places.
    if (word.endsWith(ending) && word.length - ending.length >= 2) found.push(...nominatives.map((end) => word.slice(0, -ending.length) + end));
  }
  return [...new Set(found)].filter((form) => form !== word && !NO_WORD_RE.test(form));
}

// "нижнем новгороде" -> "нижний новгород". A part such as "на" in "ростове-на-дону" stays as it is.
function baseForms(name, lang) {
  if (!CASE_ENDINGS[lang]) return [];
  const parts = name.toLowerCase().split(/([\s-]+)/);
  if (parts.length > 7) return [];
  let combinations = [""];
  parts.forEach((part, position) => {
    const options = position % 2 || part.length < 3 ? [part] : [...wordForms(part, lang), part];
    combinations = options.flatMap((option) => combinations.map((start) => start + option)).slice(0, 400);
  });
  return [...new Set(combinations)].filter((form) => form !== name.toLowerCase());
}

const ARTICLE_RE = {
  de: /^(?:die|der|den|dem|das)\s+/iu, es: /^(?:el|la|los|las)\s+/iu, fr: /^(?:(?:le|la|les)\s+|l['’]\s*)/iu,
  it: /^(?:(?:il|lo|la|i|gli|le)\s+|l['’]\s*)/iu, pt: /^(?:o|a|os|as)\s+/iu, ru: /^(?:городе|город|г)\.?\s+/iu, uk: /^(?:місті|місто|м)\.?\s+/iu, zh: /(?:市的?|的)$/u,
};

function knownPlace(name, lang) {
  const own = lookup(LANGUAGES.includes(lang) ? lang : "en");
  const direct = own.get(placeKey(name));
  if (direct) return direct;
  for (const form of baseForms(name, lang)) {
    const search = own.get(placeKey(form));
    if (search) return search;
  }
  return "";
}

/**
 * The names to look a place up by, best first. `isKnown` means there is one name and it is English; other names are
 * in the language of the search, for a service that is asked in that language.
 */
export function findPlace(typed, lang) {
  const name = String(typed || "").replace(/^[\s,.:;!?¿¡"'«»„“”。，、？！]+|[\s,.:;!?"«»„“”。，、？！]+$/gu, "").replace(/\s+/g, " ");
  if (!name) return { names: [], isKnown: false };
  const bare = ARTICLE_RE[lang] ? name.replace(ARTICLE_RE[lang], "") : name;
  for (const form of new Set([name, bare])) {
    const search = knownPlace(form, lang);
    if (search) return { names: [search], isKnown: true };
  }
  // "rom italien", "лондон, великобритания"
  const words = name.split(/\s*,\s*|\s+/);
  for (let cut = 1; cut < words.length; cut += 1) {
    const town = knownPlace(words.slice(0, cut).join(" "), lang);
    const region = town && knownPlace(words.slice(cut).join(" "), lang);
    if (region) return { names: [`${town}, ${region}`], isKnown: true };
  }
  const guesses = baseForms(bare, lang).slice(0, 3);
  return { names: INFLECTED_RE[lang]?.test(bare.toLowerCase()) ? [...guesses, bare] : [bare, ...guesses], isKnown: false };
}

/** A known place's name in the language of a page, from the English name that findPlace() gives; else "". */
export function placeLabel(search, locale) {
  const wanted = String(search || "").toLowerCase();
  if (!wanted) return "";
  const columns = rowOf(wanted)?.split("|");
  if (columns) return (columns[Math.max(0, LANGUAGES.indexOf(languageOf(locale)))] || columns[0]).split("/")[0];
  const countrySearch = inEnglish(regionNames("en"));
  const code = COUNTRIES.find((one) => countrySearch(one) === wanted);
  return code ? regionNames(locale || "en")(code) : "";
}

/** "Restaurant china" and "bank austria" are names, but "restaurant rom" is a place to look in. */
export const isTown = (search) => Boolean(rowOf(String(search || "").toLowerCase()));

// Known places that share their English name with a place the services find first or with their own state, or that
// the services spell in another way.
const CLEAR_NAMES = { georgia: "sakartvelo", marrakech: "marrakesh", oaxaca: "oaxaca de juárez", santiago: "santiago de chile" };

/** What to ask a place service for a known place. */
export const clearName = (search) => CLEAR_NAMES[search] || search;

function listNames(lang, accepts) {
  const list = {};
  const add = (name, search, isTownName) => {
    if (name.length > 1 && accepts(isTownName)) (list[search] ||= []).push(name);
  };
  eachName(lang, add);
  eachName("en", add);
  return list;
}

/** For the phrase reader: {city} stands for the towns and countries known here, so no gap is needed to name one. */
export const cityNames = (lang) => ({ city: listNames(lang, () => true) });

/** The same for towns alone. */
export const townNames = (lang) => ({ town: listNames(lang, (isTownName) => isTownName) });

const ONLY_RUSSIAN_RE = /[ыэъё]/iu;
const ONLY_UKRAINIAN_RE = /[іїєґ]/iu;

/**
 * Wraps the phrase reader. Each reading of a search gets `place` (see findPlace), and its English search the English
 * name instead of the one typed. "Погода київ" and "meteo roma" fit two languages; the reading that knows the place
 * comes first, then the one in the language of the page.
 */
export function withPlaceNames(readings) {
  return (query, page = "") => {
    const text = String(query || "");
    const [isRussian, isUkrainian] = [ONLY_RUSSIAN_RE.test(text), ONLY_UKRAINIAN_RE.test(text)];
    // "котра годына в києві" has letters of both, so it is a slip.
    const isOther = ({ lang }) => (lang === "ru" && isUkrainian && !isRussian) || (lang === "uk" && isRussian && !isUkrainian);
    const rank = ({ lang, place }) => (place && !place.isKnown ? 2 : 0) + (lang === languageOf(page) ? 0 : 1);
    return readings(query).filter((reading) => !isOther(reading)).map((reading) => {
      const { city, town, place: typed } = reading.values;
      if (city || town) return { ...reading, place: { names: [city || town], isKnown: true } };
      const place = typed ? findPlace(typed, reading.lang) : null;
      if (!place?.names.length) return reading;
      const start = reading.search.lastIndexOf(typed);
      return { ...reading, place, search: reading.search.slice(0, start) + place.names[0] + reading.search.slice(start + typed.length) };
    }).sort((a, b) => rank(a) - rank(b));
  };
}
