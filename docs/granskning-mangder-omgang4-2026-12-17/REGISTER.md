# Ingrediensgranskning

Profiler och visade exempel vid tre portioner. Flera regler kan gälla beroende på användning. Skyddade uppgifter redovisas utan identifierare.

ID | Ingrediens | Primärt mått | Grundregel | Använda regler | Rader | Exempel
--- | --- | --- | --- | --- | --- | ---
1 | Fläskkarré | g | weightLoose | weightLoose | 2 | M001: 525 g; M002: 450 g
2 | Champinjoner | g | weightLoose | weightLoose, weightNormal | 3 | M001: 190 g; M006: 150 g; M046: 375 g
3 | Gul lök | st | Enhetsprofil | countHalf | 38 | M001: 1½ st; M002: 1½ st; M003: ¾ st
4 | Grädde | dl | liquid | liquid | 24 | M001: 1½ dl; M002: 1½ dl; M005: 1½ dl
5 | Buljong | dl | liquid |  | 0 |
6 | Soja | msk | liquid | liquid | 9 | M001: 2¼ tsk; M005: ¾ tsk; M018: 2¼ tsk
7 | Smör/olja | msk | liquid | liquid | 2 | M009: 2¼ tsk; M010: 1½ msk
8 | Salt | krm | spice | spice, spicePrecise | 55 | M001: 4 krm; M002: 4 krm; M004: 4 krm
9 | Svartpeppar | tsk | spice | spice | 42 | M001: 2 krm; M002: 4 krm; M004: 2 krm
10 | Tortillabröd | st | Enhetsprofil | countWhole | 2 | M007: 6 st; M056: 6 st
11 | Fryst majs | g | weightLoose | weightNormal, weightLoose | 3 | M006: 115 g; M007: 150 g; M032: 75 g
12 | Gurka | st | Enhetsprofil | countProduce, weightLoose | 5 | M004: ¾ st; M007: ¾ st; M011: ¾ st
13 | Paprika | st | Enhetsprofil | countHalf | 6 | M006: ¾ st; M007: ¾ st; M030: 1½ st
14 | Tacokrydda | g | weightPrecise | weightLoose | 2 | M007: 20 g; M056: 6 g
15 | Gräddfil | dl | liquid | liquid | 3 | M007: 2¼ dl; M055: ¾ dl; M056: 1½ dl
16 | Riven ost | g | weightLoose | weightNormal, weightLoose | 11 | M006: 190 g; M007: 110 g; M011: 110 g
17 | Tacosås | dl | liquid | liquid | 1 | M007: 1¾ dl
18 | Tacochips | g | weightLoose | exact | 1 | M007: ¾ påse
19 | Rödlök | st | Enhetsprofil | countHalf | 3 | M007: ¾ st; M013: ⅜ st; M032: ¾ st
21 | Köttfärs | g | weightLoose | weightLoose | 11 | M005: 450 g; M007: 375 g; M011: 300 g
22 | Morötter | st | Enhetsprofil | countHalf, weightLoose, weightNormal | 13 | M001: 1½ st; M008: 1½ st; M012: 1½ st
23 | Vitlök | klyftor | Enhetsprofil | countHalf | 22 | M001: 1½ klyftor; M012: 1½ klyftor; M014: 1½ klyftor
24 | Tomatpuré | msk | liquid | liquid | 14 | M001: 1½ msk; M012: 1½ msk; M014: 1½ msk
25 | Vetemjöl | dl | dry | dry, dryPrecise | 24 | M001: 2¼ tsk; M005: 2¼ tsk; M008: ¾ dl
26 | Potatis | g | weightLoose | weightLoose | 26 | M001: 600 g; M002: 675 g; M005: 675 g
27 | Broccoli | g | weightLoose | weightLoose | 4 | M002: 300 g; M025: 300 g; M034: 225 g
28 | Kycklingfilé | g | weightLoose | weightLoose | 15 | M003: 450 g; M015: 450 g; M023: 375 g
29 | Ris | dl | riceVolume | weightNormal, riceVolume, dry | 13 | M003: 225 g; M004: 225 g; M016: 260 g
30 | Färdig currysås | g | weightNormal | weightNormal | 1 | M003: 600 g
31 | Frysta wokgrönsaker | g | weightLoose | weightLoose | 3 | M003: 300 g; M033: 450 g; M042: 375 g
32 | Kycklingklubbor | g | weightLoose | weightLoose | 1 | M004: 900 g
33 | Salladsmix | g | weightLoose | weightLoose, weightNormal | 4 | M004: 110 g; M006: 115 g; M014: 110 g
34 | Tomater | st | Enhetsprofil | countHalf, weightLoose | 5 | M004: 1½ st; M011: 225 g; M013: ¾ st
35 | Matyoghurt | dl | liquid | liquid | 7 | M004: 1½ dl; M010: 1½ dl; M021: 1,1 dl
36 | Citron | st | Enhetsprofil | countProduce | 11 | M004: ¾ st; M010: ¾ st; M027: ¾ st
37 | Paprikapulver | tsk | spice | spice | 11 | M004: 1½ tsk; M015: 4 krm; M016: 4 krm
38 | Ströbröd | dl | dry | dry | 7 | M005: 0,55 dl; M010: 1,1 dl; M018: 0,55 dl
39 | Mjölk | dl | liquid | liquid | 21 | M005: 1,1 dl; M008: 1½ dl; M009: 1½ dl
40 | Ägg | st | egg | egg, eggPrecise | 21 | M005: ¾ st; M008: 1½ st; M010: ¾ st
41 | Lingonsylt | dl | liquid | liquid | 6 | M005: ¾ dl; M008: 1½ dl; M018: 1½ dl
42 | Pizzakit med deg och tomatsås | kit | Enhetsprofil | exact | 1 | M006: 1½ kit
43 | Skinka | g | weightLoose | weightNormal, weightLoose | 2 | M006: 115 g; M038: 90 g
44 | Oregano | tsk | spice | spicePrecise, spice | 5 | M006: 1½ tsk; M012: 4 krm; M014: 4 krm
45 | Stekfläsk | g | weightLoose | weightLoose | 2 | M008: 375 g; M057: 525 g
46 | Grillkorv | st | Enhetsprofil | countWhole, weightLoose | 2 | M009: 6 st; M041: 450 g
47 | Smör | g | weightNormal | liquid, weightNormal | 53 | M001: 1½ msk; M003: 2¼ tsk; M005: 1½ msk
48 | Gröna ärtor | g | weightLoose | liquid, weightLoose | 4 | M009: 1½ dl; M017: 1½ dl; M023: 110 g
49 | Senap | msk | liquid | liquid | 7 | M009: 1½ msk; M013: 1½ msk; M017: 1½ msk
50 | Sej | g | weightLoose | weightLoose | 4 | M010: 450 g; M027: 450 g; M049: 450 g
51 | Dill | msk | liquid | liquid | 4 | M010: 1½ msk; M027: 2½ msk; M049: 2½ msk
52 | Makaroner | g | weightNormal | weightNormal | 2 | M011: 260 g; M041: 300 g
53 | Spaghetti | g | weightNormal | weightNormal | 2 | M012: 300 g; M053: 300 g
54 | Krossade tomater | g | weightNormal | weightNormal | 9 | M012: 300 g; M014: 300 g; M024: 300 g
55 | Färdiga hamburgare | st | Enhetsprofil | countWhole | 1 | M013: 3 st
56 | Hamburgerbröd | st | Enhetsprofil | countWhole | 2 | M013: 3 st; M021: 3 st
57 | Frysta pommes | g | weightLoose | weightLoose | 3 | M013: 750 g; M043: 600 g; M055: 600 g
58 | Hamburgerdressing | msk | liquid | liquid | 1 | M013: 3 msk
59 | Skivad ost | skivor | Enhetsprofil | countHalf | 3 | M013: 3 skivor; M022: 3 skivor; M029: 6 skivor
60 | Lasagneplattor | g | weightLoose | weightLoose | 1 | M014: 190 g
61 | Falukorv | g | weightLoose | weightLoose | 2 | M016: 450 g; M017: 450 g
62 | Ketchup | msk | liquid | liquid | 4 | M013: 1½ msk; M017: 1½ msk; M035: 3 msk
63 | Högrev | g | weightLoose | weightLoose | 4 | M020: 600 g; M030: 525 g; M044: 525 g
64 | Palsternacka | st | Enhetsprofil | countHalf, weightLoose | 2 | M020: 1½ st; M044: 190 g
65 | Timjan | tsk | spice | spice | 2 | M020: 4 krm; M044: 4 krm
66 | Picnicbog | g | weightLoose | weightLoose | 2 | M021: 900 g; M043: 675 g
67 | Vitkål | g | weightLoose | weightLoose, countProduce | 3 | M021: 225 g; M039: ¾ st; M052: 675 g
68 | Majonnäs | dl | liquid | liquid | 3 | M021: 2½ msk; M032: 0,55 dl; M055: 1,1 dl
69 | Äppelcidervinäger | msk | liquid | liquid | 2 | M021: 2¼ tsk; M035: 1½ msk
70 | BBQ-sås | dl | liquid | liquid | 1 | M021: 1,1 dl
71 | Purjolök | st | Enhetsprofil | countHalf | 4 | M022: 1½ st; M023: ¾ st; M044: ¾ st
72 | Grönsaksbuljong | dl | liquid | liquid | 3 | M022: 5 dl; M029: 3¾ dl; M050: 5 dl
73 | Bröd | skivor | Enhetsprofil | countWhole | 5 | M022: 3 skivor; M023: 3 skivor; M029: 6 skivor
74 | Naanbröd | st | Enhetsprofil | countWhole | 2 | M024: 3 st; M036: 3 st
75 | Garam masala | tsk | spice | spice | 3 | M024: 1½ tsk; M036: 1½ tsk; M037: 1½ tsk
76 | Ingefära | tsk | liquid | liquid | 5 | M024: 1½ tsk; M033: 2¼ tsk; M036: 2¼ tsk
77 | Färdig teriyakisås | dl | liquid | liquid | 1 | M025: 1½ dl
78 | Sesamfrön | msk | liquid | liquid | 1 | M025: 2¼ tsk
79 | Risnudlar | g | weightLoose | weightLoose | 2 | M026: 190 g; M033: 225 g
80 | Böngroddar | g | weightLoose | weightLoose | 1 | M026: 110 g
81 | Salladslök | st | Enhetsprofil | countHalf | 2 | M026: 3 st; M042: 1½ st
82 | Jordnötter | g | weightLoose | weightLoose | 1 | M026: 60 g
83 | Tamarindpasta | msk | liquid | liquid | 1 | M026: 1½ msk
84 | Fisksås | msk | liquid | liquid | 2 | M026: 1½ msk; M034: 2¼ tsk
85 | Lime | st | Enhetsprofil | exact | 3 | M026: 1½ st; M033: ¾ st; M034: ¾ st
86 | Farinsocker | msk | dry | dry | 3 | M026: 17,5 ml; M035: 1½ msk; M043: 1½ msk
87 | Chiliflakes | tsk | spice | spice | 3 | M026: 2 krm; M031: 2 krm; M045: 1 krm
88 | Gula ärtor | g | weightLoose | weightLoose | 1 | M028: 375 g
89 | Rimmat fläsk | g | weightLoose | weightLoose | 1 | M028: 300 g
90 | Mejram | tsk | spice | spice | 1 | M028: 4 krm
91 | Kummin | tsk | spice | spice | 1 | M030: 2 krm
92 | Kidneybönor | g | weightNormal | weightNormal | 1 | M031: 345 g
93 | Spiskummin | tsk | spice | spice | 4 | M031: 1½ tsk; M036: 4 krm; M037: 4 krm
94 | Bakpotatis | st | Enhetsprofil | countWhole | 1 | M032: 3 st
95 | Äggnudlar | g | weightLoose | weightLoose | 1 | M033: 225 g
96 | Sweet chilisås | dl | liquid | liquid | 1 | M033: 1,1 dl
97 | Majsstärkelse | msk | liquid | liquid | 4 | M033: 2¼ tsk; M035: 2¼ tsk; M043: 2¼ tsk
98 | Kokosmjölk | dl | liquid | exact, liquid | 2 | M034: 1½ burkar; M045: 3 dl
99 | Röd currypasta | msk | liquid | liquid | 1 | M034: 1½ msk
100 | Ananas i bitar | g | weightLoose | weightLoose | 1 | M035: 300 g
101 | Gurkmeja | tsk | spice | spice | 2 | M037: 2 krm; M045: 2 krm
102 | Potatismospulver | g | weightLoose |  | 0 |
103 | Amerikansk grönsaksblandning | g | weightLoose | weightLoose | 1 | M040: 375 g
104 | Lagerblad | st | leaf | leaf | 2 | M044: 1½ st; M051: 1½ st
105 | Kikärter | g | weightNormal | weightNormal | 1 | M045: 345 g
106 | Fryst spenat | g | weightLoose | weightLoose | 2 | M045: 150 g; M058: 110 g
107 | Tagliatelle | g | weightLoose | weightLoose | 2 | M046: 300 g; M058: 300 g
108 | Vegetarisk hårdost | g | weightLoose | weightLoose | 2 | M046: 75 g; M058: 50 g
109 | Persilja | msk | liquid | liquid | 1 | M046: 2¼ tsk
110 | Sylt | g | weightLoose | weightNormal | 1 | M047: 225 g
111 | Bacon | g | package | package | 4 | M006: 120 g; M013: 120 g; M048: 225 g
112 | Strösocker | dl | dry | dryPrecise | 10 | D001: 2¼ dl; D002: ¾ msk; D003: 5 msk
113 | Kakao | dl | dry | dryPrecise | 4 | D001: 3¾ msk; D003: 2½ msk; D006: 2½ msk
114 | Vaniljsocker | tsk | spice | spicePrecise | 8 | D001: 1½ tsk; D003: ¾ tsk; D006: ¾ tsk
115 | Vispgrädde | dl | liquid | liquid | 8 | D001: 2¼ dl; D006: 1½ dl; D007: 1½ dl
116 | Hallon | g | weightLoose | weightNormal | 3 | D001: 95 g; D010: 95 g; D013: 190 g
117 | Bananer | st | Enhetsprofil | countHalf | 4 | D002: 3 st; D007: 3 st; D010: 2 st
118 | Bakpulver | tsk | spicePrecise | spicePrecise | 5 | D002: ¾ tsk; D008: ¾ tsk; D009: 1½ tsk
119 | Kallt vatten | dl | liquid | liquid | 4 | D002: 1½ dl; D003: 1½ msk; M049: 6 dl
120 | Neutral frityrolja | l | fryingFat | fatPrecise, fryingFat | 2 | D002: 10 dl; M055: 1 l
121 | Vaniljglass | g | weightLoose | weightNormal | 4 | D002: 375 g; D004: 300 g; D007: 300 g
122 | Chokladsås | dl | liquid | liquid | 4 | D002: ¾ dl; D004: ¾ dl; D007: ¾ dl
123 | Kokosflingor | dl | dry | dryPrecise | 2 | D002: 2½ msk; D003: 5 msk
124 | Havregryn | dl | dry | dryPrecise | 2 | D003: 2¼ dl; D005: 1,1 dl
125 | Kaffe | msk | liquid | liquid | 1 | D003: 1½ msk
126 | Chokladglass | g | weightLoose | weightNormal | 1 | D004: 300 g
127 | Jordgubbar | g | weightLoose | weightNormal | 3 | D004: 150 g; D009: 150 g; D014: 225 g
128 | Hasselnötter | g | weightLoose | weightNormal | 2 | D004: 37,5 g; D007: 37,5 g
129 | Glassrån | st | Enhetsprofil | countWhole | 1 | D004: 3 st
130 | Äpplen | st | Enhetsprofil | countHalf | 1 | D005: 3 st
131 | Kanel | tsk | spice | spicePrecise | 2 | D005: ¾ tsk; D015: 1½ tsk
132 | Vaniljsås | dl | liquid | liquid | 1 | D005: 3 dl
133 | Jordgubbsglass | g | weightLoose | weightNormal | 1 | D007: 300 g
134 | Cocktailbär | st | Enhetsprofil | countWhole | 1 | D007: 3 st
135 | Potatismjöl | dl | dry | dryPrecise | 1 | D008: 2½ msk
136 | Hallonsylt | dl | liquid | liquid | 1 | D008: ¾ dl
137 | Blåbär | g | weightLoose | weightNormal | 1 | D009: 115 g
138 | Lönnsirap | dl | liquid | liquid | 1 | D009: ¾ dl
139 | Maränger | g | weightLoose | weightNormal | 1 | D010: 90 g
140 | Rapsolja | dl | fryingFat | fryingFat, liquid, fatPrecise | 43 | M001: 1½ msk; M002: 2¼ msk; M003: 2 tsk
141 | Benfri picnicbog | g | weightLoose | weightLoose | 1 | M001: 525 g
142 | Benfri fläskbog | g | weightLoose | weightLoose | 3 | M001: 525 g; M021: 900 g; M043: 675 g
143 | Fryst broccoli | g | weightLoose | weightLoose | 2 | M002: 300 g; M050: 525 g
144 | Färdig sötsur sås | g | weightLoose | weightLoose | 1 | M003: 600 g
145 | Kycklingvingar | g | weightLoose | weightLoose | 1 | M004: 900 g
146 | Rimmat sidfläsk | g | weightLoose | weightLoose | 2 | M008: 375 g; M028: 300 g
147 | Hotdog | st | Enhetsprofil | countWhole, weightLoose | 2 | M009: 6 st; M041: 450 g
148 | Alaska pollock | g | weightLoose | weightLoose | 4 | M010: 450 g; M027: 450 g; M049: 450 g
149 | Torsk | g | weightLoose | weightLoose | 1 | M010: 450 g
150 | Snabbmakaroner | g | weightLoose | weightLoose | 1 | M011: 275 g
151 | Blandfärs | g | weightLoose | weightLoose | 5 | M011: 300 g; M012: 375 g; M014: 375 g
152 | Grytbitar av nöt för långkok | g | weightLoose | weightLoose | 2 | M030: 525 g; M044: 525 g
153 | Svarta bönor, avrunna | g | weightLoose | weightLoose | 1 | M031: 345 g
154 | Färdiglagad kyckling | g | weightLoose | weightLoose | 1 | M032: 375 g
155 | Köttbuljong | dl | liquid | liquid | 10 | M001: 2¼ dl; M002: ¾ dl; M005: 1½ dl
156 | Oxbuljong | dl | liquid | liquid | 4 | M020: 3¾ dl; M030: 6 dl; M044: 11 dl
157 | Kycklingbuljong | dl | liquid | liquid | 2 | M023: 6 dl; M059: 11 dl
158 | Saltfattig köttbuljong | dl | liquid | liquid | 1 | M043: 2¼ dl
159 | Salladsblad | st | Enhetsprofil | countWhole | 1 | M013: 3 st
160 | Saltgurka | g | weightLoose | weightLoose | 2 | M013: 60 g; M055: 50 g
161 | Picklad gurka | g | weightLoose | weightLoose | 1 | M013: 60 g
162 | Mjölig potatis | g | weightLoose | weightLoose | 2 | M040: 900 g; M059: 550 g
163 | Grönsaksbuljongtärningar | st | Enhetsprofil | countProduce | 1 | M049: 1½ st
164 | Risgrynsgröt | g | weightLoose | weightNormal | 1 | D011: 375 g
165 | Apelsin | st | Enhetsprofil | countHalf | 1 | D011: 1½ st
166 | Sötad kondenserad mjölk | g | weightLoose | weightNormal | 1 | D012: 75 g
167 | Frysta chicken nuggets | g | weightLoose | weightLoose | 1 | M013: 300 g
168 | Mandariner | st | Enhetsprofil | countHalf | 1 | D011: 3 st
169 | Ghee | g | weightLoose | weightNormal | 1 | D012: 30 g
170 | Ljus sirap | msk | liquid | liquid | 2 | M039: 1½ msk; M052: 1½ msk
171 | Kryddpepparkorn | st | Enhetsprofil | countWhole | 1 | M051: 8 st
172 | Inlagda rödbetor | g | weightLoose | weightLoose | 1 | M051: 150 g
173 | Grana Padano | g | weightLoose | weightLoose | 1 | M053: 75 g
174 | Benfri fläskkotlett | g | weightLoose | weightLoose | 1 | M054: 525 g
175 | Parmesan | g | weightLoose | weightLoose | 2 | M053: 75 g; M058: 50 g
176 | Fast potatis | g | weightLoose | weightLoose | 1 | M059: 375 g
177 | Majskolvar | st | Enhetsprofil | countHalf | 1 | M059: 1½ st
178 | Guascas, torkad | msk | spice | spice | 1 | M059: 1½ msk
179 | Kapris | msk | liquid | liquid | 1 | M059: 2¼ msk
180 | Avokado | st | Enhetsprofil | countProduce | 1 | M059: 1½ st
181 | Fläskfilé | g | weightLoose | weightLoose | 1 | M060: 525 g
182 | Gelatinblad | st | Enhetsprofil | precision | 1 | D013: 1½ st
183 | Digestivekex | g | weightLoose | weightNormal | 1 | D014: 150 g
184 | Färskost | g | weightLoose | weightNormal | 2 | D014: 225 g; D015: 150 g
185 | Florsocker | dl | dry | dryPrecise | 3 | D014: 5 msk; D015: 1,1 dl; D016: 3¾ msk
186 | Bikarbonat | tsk | spicePrecise | spicePrecise | 1 | D015: ⅜ tsk
187 | Savoiardikex | g | weightLoose | weightNormal | 1 | D016: 150 g
188 | Mascarpone | g | weightLoose | weightNormal | 1 | D016: 190 g
189 | Malet koffeinfritt kaffe | g | weightLoose | weightNormal | 1 | D016: 19 g
190 | Fläskytterfilé | g | weightLoose | weightLoose | 1 | M060: 525 g
Skyddad | Utelämnad ur offentlig rapport | – | Hushållsspecifik | Kontrollerad | 1 | Privat innehåll visas endast för behörigt hushåll
