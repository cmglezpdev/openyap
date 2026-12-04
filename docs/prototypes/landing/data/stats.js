// Aggregates from the operator's own OpenYap database. No dictation text.
window.OPENYAP_STATS = {
 "note": "Aggregates from the operator's own OpenYap database, Jul 24 to Dec 3 2026 (UTC). No dictation text.",
 "updated": "2026-12-03",
 "totals": {
  "dictations": 2915,
  "words": 621047,
  "audioSeconds": 282256,
  "costUsd": 8.25,
  "wordsPerMinute": 128
 },
 "byHourUtc": [
  159,
  181,
  157,
  188,
  149,
  102,
  20,
  0,
  0,
  0,
  0,
  0,
  0,
  7,
  113,
  90,
  172,
  209,
  191,
  148,
  208,
  268,
  273,
  280
 ],
 "models": [
  {
   "kind": "transcription",
   "model": "openai/gpt-4o-mini-transcribe",
   "requests": 2887,
   "avgMs": 5057,
   "words": 617694,
   "costUsd": 7.511
  },
  {
   "kind": "cleanup",
   "model": "google/gemini-2.5-flash-lite",
   "requests": 2869,
   "avgMs": 1470,
   "words": 559699,
   "costUsd": 0.557
  },
  {
   "kind": "cleanup",
   "model": "openai/gpt-5-nano",
   "requests": 28,
   "avgMs": 10846,
   "words": 4444,
   "costUsd": 0.037
  },
  {
   "kind": "transcription",
   "model": "openai/whisper-1",
   "requests": 24,
   "avgMs": 4047,
   "words": 3326,
   "costUsd": 0.141
  },
  {
   "kind": "transcription",
   "model": "assemblyai/universal-2",
   "requests": 3,
   "avgMs": 4012,
   "words": 20,
   "costUsd": 0.0
  },
  {
   "kind": "transcription",
   "model": "fish-audio/transcribe-2-pro",
   "requests": 1,
   "avgMs": 934,
   "words": 7,
   "costUsd": 0.0
  }
 ],
 "daily": [
  {
   "date": "2026-07-24",
   "dictations": 8,
   "words": 603,
   "audioSeconds": 251,
   "costUsd": 0.0347,
   "transcribeMs": 0,
   "cleanupMs": 0
  },
  {
   "date": "2026-07-25",
   "dictations": 3,
   "words": 368,
   "audioSeconds": 154,
   "costUsd": 0.0189,
   "transcribeMs": 0,
   "cleanupMs": 0
  },
  {
   "date": "2026-07-26",
   "dictations": 14,
   "words": 2381,
   "audioSeconds": 1010,
   "costUsd": 0.1249,
   "transcribeMs": 3765,
   "cleanupMs": 9410
  },
  {
   "date": "2026-07-27",
   "dictations": 23,
   "words": 4588,
   "audioSeconds": 0,
   "costUsd": 0.0589,
   "transcribeMs": 4204,
   "cleanupMs": 1704
  },
  {
   "date": "2026-07-28",
   "dictations": 21,
   "words": 4057,
   "audioSeconds": 0,
   "costUsd": 0.0508,
   "transcribeMs": 4113,
   "cleanupMs": 2014
  },
  {
   "date": "2026-07-29",
   "dictations": 14,
   "words": 1637,
   "audioSeconds": 0,
   "costUsd": 0.0208,
   "transcribeMs": 3159,
   "cleanupMs": 2504
  },
  {
   "date": "2026-07-30",
   "dictations": 17,
   "words": 3686,
   "audioSeconds": 0,
   "costUsd": 0.0518,
   "transcribeMs": 4844,
   "cleanupMs": 1959
  },
  {
   "date": "2026-07-31",
   "dictations": 14,
   "words": 2434,
   "audioSeconds": 0,
   "costUsd": 0.0311,
   "transcribeMs": 3879,
   "cleanupMs": 1455
  },
  {
   "date": "2026-08-01",
   "dictations": 11,
   "words": 1216,
   "audioSeconds": 0,
   "costUsd": 0.0154,
   "transcribeMs": 2488,
   "cleanupMs": 1109
  },
  {
   "date": "2026-08-02",
   "dictations": 16,
   "words": 4288,
   "audioSeconds": 1589,
   "costUsd": 0.0527,
   "transcribeMs": 4708,
   "cleanupMs": 1583
  },
  {
   "date": "2026-08-03",
   "dictations": 7,
   "words": 1728,
   "audioSeconds": 826,
   "costUsd": 0.0225,
   "transcribeMs": 4888,
   "cleanupMs": 1790
  },
  {
   "date": "2026-08-04",
   "dictations": 5,
   "words": 1748,
   "audioSeconds": 766,
   "costUsd": 0.0221,
   "transcribeMs": 6057,
   "cleanupMs": 2019
  },
  {
   "date": "2026-08-06",
   "dictations": 3,
   "words": 362,
   "audioSeconds": 155,
   "costUsd": 0.0046,
   "transcribeMs": 2825,
   "cleanupMs": 1216
  },
  {
   "date": "2026-08-07",
   "dictations": 13,
   "words": 4745,
   "audioSeconds": 2070,
   "costUsd": 0.0586,
   "transcribeMs": 6584,
   "cleanupMs": 1909
  },
  {
   "date": "2026-08-08",
   "dictations": 7,
   "words": 1374,
   "audioSeconds": 631,
   "costUsd": 0.0181,
   "transcribeMs": 3752,
   "cleanupMs": 1204
  },
  {
   "date": "2026-08-09",
   "dictations": 1,
   "words": 872,
   "audioSeconds": 365,
   "costUsd": 0.0105,
   "transcribeMs": 12919,
   "cleanupMs": 4076
  },
  {
   "date": "2026-08-10",
   "dictations": 24,
   "words": 9592,
   "audioSeconds": 3006,
   "costUsd": 0.1022,
   "transcribeMs": 5965,
   "cleanupMs": 1678
  },
  {
   "date": "2026-08-11",
   "dictations": 11,
   "words": 5299,
   "audioSeconds": 2161,
   "costUsd": 0.0637,
   "transcribeMs": 6927,
   "cleanupMs": 2536
  },
  {
   "date": "2026-08-12",
   "dictations": 10,
   "words": 3547,
   "audioSeconds": 1537,
   "costUsd": 0.0446,
   "transcribeMs": 5450,
   "cleanupMs": 1909
  },
  {
   "date": "2026-08-13",
   "dictations": 17,
   "words": 5219,
   "audioSeconds": 2256,
   "costUsd": 0.0655,
   "transcribeMs": 5475,
   "cleanupMs": 1759
  },
  {
   "date": "2026-08-14",
   "dictations": 40,
   "words": 10618,
   "audioSeconds": 4671,
   "costUsd": 0.1352,
   "transcribeMs": 4962,
   "cleanupMs": 1624
  },
  {
   "date": "2026-08-15",
   "dictations": 38,
   "words": 9489,
   "audioSeconds": 4669,
   "costUsd": 0.1294,
   "transcribeMs": 4935,
   "cleanupMs": 1587
  },
  {
   "date": "2026-08-16",
   "dictations": 8,
   "words": 873,
   "audioSeconds": 427,
   "costUsd": 0.0121,
   "transcribeMs": 2709,
   "cleanupMs": 936
  },
  {
   "date": "2026-08-17",
   "dictations": 8,
   "words": 3024,
   "audioSeconds": 1334,
   "costUsd": 0.038,
   "transcribeMs": 6225,
   "cleanupMs": 2022
  },
  {
   "date": "2026-08-18",
   "dictations": 1,
   "words": 398,
   "audioSeconds": 173,
   "costUsd": 0.0049,
   "transcribeMs": 6598,
   "cleanupMs": 2244
  },
  {
   "date": "2026-08-19",
   "dictations": 10,
   "words": 2854,
   "audioSeconds": 1246,
   "costUsd": 0.0361,
   "transcribeMs": 5277,
   "cleanupMs": 1591
  },
  {
   "date": "2026-08-20",
   "dictations": 5,
   "words": 301,
   "audioSeconds": 181,
   "costUsd": 0.0046,
   "transcribeMs": 2342,
   "cleanupMs": 797
  },
  {
   "date": "2026-08-21",
   "dictations": 5,
   "words": 2079,
   "audioSeconds": 882,
   "costUsd": 0.0264,
   "transcribeMs": 6494,
   "cleanupMs": 2183
  },
  {
   "date": "2026-08-22",
   "dictations": 5,
   "words": 3448,
   "audioSeconds": 1504,
   "costUsd": 0.0433,
   "transcribeMs": 10100,
   "cleanupMs": 3191
  },
  {
   "date": "2026-08-23",
   "dictations": 2,
   "words": 1136,
   "audioSeconds": 588,
   "costUsd": 0.0154,
   "transcribeMs": 8956,
   "cleanupMs": 2624
  },
  {
   "date": "2026-08-24",
   "dictations": 15,
   "words": 4938,
   "audioSeconds": 2371,
   "costUsd": 0.0652,
   "transcribeMs": 6130,
   "cleanupMs": 1888
  },
  {
   "date": "2026-08-25",
   "dictations": 9,
   "words": 2041,
   "audioSeconds": 926,
   "costUsd": 0.0263,
   "transcribeMs": 4314,
   "cleanupMs": 1529
  },
  {
   "date": "2026-08-26",
   "dictations": 13,
   "words": 3005,
   "audioSeconds": 1429,
   "costUsd": 0.0389,
   "transcribeMs": 5242,
   "cleanupMs": 1764
  },
  {
   "date": "2026-08-27",
   "dictations": 6,
   "words": 2868,
   "audioSeconds": 1405,
   "costUsd": 0.0379,
   "transcribeMs": 8191,
   "cleanupMs": 2481
  },
  {
   "date": "2026-08-28",
   "dictations": 6,
   "words": 2069,
   "audioSeconds": 952,
   "costUsd": 0.0264,
   "transcribeMs": 7102,
   "cleanupMs": 1998
  },
  {
   "date": "2026-08-29",
   "dictations": 2,
   "words": 1446,
   "audioSeconds": 606,
   "costUsd": 0.0174,
   "transcribeMs": 11210,
   "cleanupMs": 2794
  },
  {
   "date": "2026-08-30",
   "dictations": 37,
   "words": 11825,
   "audioSeconds": 5363,
   "costUsd": 0.1509,
   "transcribeMs": 6529,
   "cleanupMs": 1879
  },
  {
   "date": "2026-08-31",
   "dictations": 25,
   "words": 5751,
   "audioSeconds": 2450,
   "costUsd": 0.0732,
   "transcribeMs": 4666,
   "cleanupMs": 1349
  },
  {
   "date": "2026-09-01",
   "dictations": 18,
   "words": 2072,
   "audioSeconds": 908,
   "costUsd": 0.0269,
   "transcribeMs": 3335,
   "cleanupMs": 967
  },
  {
   "date": "2026-09-02",
   "dictations": 23,
   "words": 6753,
   "audioSeconds": 3195,
   "costUsd": 0.0895,
   "transcribeMs": 5781,
   "cleanupMs": 1933
  },
  {
   "date": "2026-09-03",
   "dictations": 28,
   "words": 3369,
   "audioSeconds": 1440,
   "costUsd": 0.0439,
   "transcribeMs": 3043,
   "cleanupMs": 1060
  },
  {
   "date": "2026-09-04",
   "dictations": 9,
   "words": 1878,
   "audioSeconds": 801,
   "costUsd": 0.0237,
   "transcribeMs": 4692,
   "cleanupMs": 1345
  },
  {
   "date": "2026-09-05",
   "dictations": 5,
   "words": 1812,
   "audioSeconds": 687,
   "costUsd": 0.0216,
   "transcribeMs": 5067,
   "cleanupMs": 1827
  },
  {
   "date": "2026-09-06",
   "dictations": 6,
   "words": 746,
   "audioSeconds": 433,
   "costUsd": 0.0107,
   "transcribeMs": 3059,
   "cleanupMs": 1022
  },
  {
   "date": "2026-09-07",
   "dictations": 5,
   "words": 1358,
   "audioSeconds": 586,
   "costUsd": 0.017,
   "transcribeMs": 4508,
   "cleanupMs": 1532
  },
  {
   "date": "2026-09-08",
   "dictations": 21,
   "words": 3289,
   "audioSeconds": 1541,
   "costUsd": 0.0433,
   "transcribeMs": 3536,
   "cleanupMs": 1183
  },
  {
   "date": "2026-09-09",
   "dictations": 44,
   "words": 8565,
   "audioSeconds": 3484,
   "costUsd": 0.1059,
   "transcribeMs": 4124,
   "cleanupMs": 1366
  },
  {
   "date": "2026-09-10",
   "dictations": 42,
   "words": 7368,
   "audioSeconds": 3403,
   "costUsd": 0.0956,
   "transcribeMs": 4068,
   "cleanupMs": 1292
  },
  {
   "date": "2026-09-11",
   "dictations": 13,
   "words": 2632,
   "audioSeconds": 1279,
   "costUsd": 0.0354,
   "transcribeMs": 5177,
   "cleanupMs": 1394
  },
  {
   "date": "2026-09-12",
   "dictations": 1,
   "words": 329,
   "audioSeconds": 141,
   "costUsd": 0.004,
   "transcribeMs": 4823,
   "cleanupMs": 1508
  },
  {
   "date": "2026-09-13",
   "dictations": 17,
   "words": 4702,
   "audioSeconds": 2174,
   "costUsd": 0.0611,
   "transcribeMs": 4390,
   "cleanupMs": 1576
  },
  {
   "date": "2026-09-14",
   "dictations": 21,
   "words": 3535,
   "audioSeconds": 1597,
   "costUsd": 0.0454,
   "transcribeMs": 3670,
   "cleanupMs": 1266
  },
  {
   "date": "2026-09-15",
   "dictations": 19,
   "words": 3347,
   "audioSeconds": 1528,
   "costUsd": 0.0437,
   "transcribeMs": 3524,
   "cleanupMs": 1280
  },
  {
   "date": "2026-09-16",
   "dictations": 17,
   "words": 3525,
   "audioSeconds": 1490,
   "costUsd": 0.0434,
   "transcribeMs": 4201,
   "cleanupMs": 1431
  },
  {
   "date": "2026-09-17",
   "dictations": 14,
   "words": 3073,
   "audioSeconds": 1358,
   "costUsd": 0.0392,
   "transcribeMs": 3760,
   "cleanupMs": 2153
  },
  {
   "date": "2026-09-18",
   "dictations": 28,
   "words": 3827,
   "audioSeconds": 1662,
   "costUsd": 0.0489,
   "transcribeMs": 3568,
   "cleanupMs": 1176
  },
  {
   "date": "2026-09-19",
   "dictations": 6,
   "words": 927,
   "audioSeconds": 400,
   "costUsd": 0.0118,
   "transcribeMs": 2931,
   "cleanupMs": 1174
  },
  {
   "date": "2026-09-20",
   "dictations": 10,
   "words": 4904,
   "audioSeconds": 2151,
   "costUsd": 0.061,
   "transcribeMs": 6846,
   "cleanupMs": 2397
  },
  {
   "date": "2026-09-21",
   "dictations": 20,
   "words": 5077,
   "audioSeconds": 2200,
   "costUsd": 0.063,
   "transcribeMs": 4950,
   "cleanupMs": 1938
  },
  {
   "date": "2026-09-22",
   "dictations": 10,
   "words": 1454,
   "audioSeconds": 766,
   "costUsd": 0.0196,
   "transcribeMs": 6537,
   "cleanupMs": 2747
  },
  {
   "date": "2026-09-23",
   "dictations": 36,
   "words": 6999,
   "audioSeconds": 3230,
   "costUsd": 0.0909,
   "transcribeMs": 4411,
   "cleanupMs": 2177
  },
  {
   "date": "2026-09-24",
   "dictations": 35,
   "words": 8590,
   "audioSeconds": 4159,
   "costUsd": 0.1138,
   "transcribeMs": 5001,
   "cleanupMs": 1560
  },
  {
   "date": "2026-09-25",
   "dictations": 22,
   "words": 5938,
   "audioSeconds": 2964,
   "costUsd": 0.0792,
   "transcribeMs": 5288,
   "cleanupMs": 1550
  },
  {
   "date": "2026-09-26",
   "dictations": 5,
   "words": 2242,
   "audioSeconds": 1040,
   "costUsd": 0.0282,
   "transcribeMs": 6672,
   "cleanupMs": 2071
  },
  {
   "date": "2026-09-27",
   "dictations": 15,
   "words": 4862,
   "audioSeconds": 2163,
   "costUsd": 0.0621,
   "transcribeMs": 5097,
   "cleanupMs": 1741
  },
  {
   "date": "2026-09-28",
   "dictations": 14,
   "words": 3853,
   "audioSeconds": 2076,
   "costUsd": 0.0541,
   "transcribeMs": 7242,
   "cleanupMs": 1621
  },
  {
   "date": "2026-09-29",
   "dictations": 13,
   "words": 2503,
   "audioSeconds": 1161,
   "costUsd": 0.0329,
   "transcribeMs": 4793,
   "cleanupMs": 1396
  },
  {
   "date": "2026-09-30",
   "dictations": 20,
   "words": 4947,
   "audioSeconds": 2555,
   "costUsd": 0.0672,
   "transcribeMs": 7397,
   "cleanupMs": 1476
  },
  {
   "date": "2026-10-01",
   "dictations": 9,
   "words": 2836,
   "audioSeconds": 1431,
   "costUsd": 0.0378,
   "transcribeMs": 7257,
   "cleanupMs": 1891
  },
  {
   "date": "2026-10-02",
   "dictations": 22,
   "words": 4772,
   "audioSeconds": 2255,
   "costUsd": 0.0628,
   "transcribeMs": 4984,
   "cleanupMs": 1466
  },
  {
   "date": "2026-10-03",
   "dictations": 3,
   "words": 2061,
   "audioSeconds": 796,
   "costUsd": 0.0243,
   "transcribeMs": 10347,
   "cleanupMs": 3085
  },
  {
   "date": "2026-10-04",
   "dictations": 4,
   "words": 1355,
   "audioSeconds": 633,
   "costUsd": 0.0172,
   "transcribeMs": 6214,
   "cleanupMs": 1769
  },
  {
   "date": "2026-10-05",
   "dictations": 21,
   "words": 4409,
   "audioSeconds": 1871,
   "costUsd": 0.0554,
   "transcribeMs": 4771,
   "cleanupMs": 1377
  },
  {
   "date": "2026-10-06",
   "dictations": 14,
   "words": 3969,
   "audioSeconds": 1958,
   "costUsd": 0.053,
   "transcribeMs": 5994,
   "cleanupMs": 2105
  },
  {
   "date": "2026-10-07",
   "dictations": 5,
   "words": 2078,
   "audioSeconds": 1098,
   "costUsd": 0.0282,
   "transcribeMs": 8762,
   "cleanupMs": 2135
  },
  {
   "date": "2026-10-08",
   "dictations": 3,
   "words": 1647,
   "audioSeconds": 877,
   "costUsd": 0.0224,
   "transcribeMs": 10121,
   "cleanupMs": 2642
  },
  {
   "date": "2026-10-11",
   "dictations": 9,
   "words": 3004,
   "audioSeconds": 1458,
   "costUsd": 0.0398,
   "transcribeMs": 5397,
   "cleanupMs": 1909
  },
  {
   "date": "2026-10-12",
   "dictations": 7,
   "words": 2025,
   "audioSeconds": 909,
   "costUsd": 0.0257,
   "transcribeMs": 5170,
   "cleanupMs": 1759
  },
  {
   "date": "2026-10-13",
   "dictations": 10,
   "words": 1798,
   "audioSeconds": 855,
   "costUsd": 0.0234,
   "transcribeMs": 4964,
   "cleanupMs": 1395
  },
  {
   "date": "2026-10-14",
   "dictations": 15,
   "words": 4759,
   "audioSeconds": 2275,
   "costUsd": 0.0622,
   "transcribeMs": 7310,
   "cleanupMs": 1721
  },
  {
   "date": "2026-10-15",
   "dictations": 7,
   "words": 2528,
   "audioSeconds": 1358,
   "costUsd": 0.035,
   "transcribeMs": 10552,
   "cleanupMs": 1735
  },
  {
   "date": "2026-10-16",
   "dictations": 29,
   "words": 7224,
   "audioSeconds": 3468,
   "costUsd": 0.0947,
   "transcribeMs": 7043,
   "cleanupMs": 1449
  },
  {
   "date": "2026-10-17",
   "dictations": 12,
   "words": 5593,
   "audioSeconds": 2757,
   "costUsd": 0.0729,
   "transcribeMs": 7848,
   "cleanupMs": 2080
  },
  {
   "date": "2026-10-18",
   "dictations": 74,
   "words": 22217,
   "audioSeconds": 10100,
   "costUsd": 0.285,
   "transcribeMs": 5354,
   "cleanupMs": 1600
  },
  {
   "date": "2026-10-19",
   "dictations": 57,
   "words": 17987,
   "audioSeconds": 8090,
   "costUsd": 0.2299,
   "transcribeMs": 8252,
   "cleanupMs": 1649
  },
  {
   "date": "2026-10-20",
   "dictations": 50,
   "words": 11967,
   "audioSeconds": 5574,
   "costUsd": 0.1564,
   "transcribeMs": 7523,
   "cleanupMs": 1316
  },
  {
   "date": "2026-10-21",
   "dictations": 21,
   "words": 3185,
   "audioSeconds": 1581,
   "costUsd": 0.0431,
   "transcribeMs": 4907,
   "cleanupMs": 1144
  },
  {
   "date": "2026-10-22",
   "dictations": 11,
   "words": 3023,
   "audioSeconds": 1371,
   "costUsd": 0.0384,
   "transcribeMs": 7504,
   "cleanupMs": 1457
  },
  {
   "date": "2026-10-23",
   "dictations": 26,
   "words": 8781,
   "audioSeconds": 4291,
   "costUsd": 0.1162,
   "transcribeMs": 11206,
   "cleanupMs": 1736
  },
  {
   "date": "2026-10-24",
   "dictations": 4,
   "words": 727,
   "audioSeconds": 311,
   "costUsd": 0.0092,
   "transcribeMs": 4846,
   "cleanupMs": 1169
  },
  {
   "date": "2026-10-25",
   "dictations": 8,
   "words": 1649,
   "audioSeconds": 853,
   "costUsd": 0.0224,
   "transcribeMs": 5348,
   "cleanupMs": 1233
  },
  {
   "date": "2026-10-26",
   "dictations": 3,
   "words": 606,
   "audioSeconds": 250,
   "costUsd": 0.0075,
   "transcribeMs": 7292,
   "cleanupMs": 1345
  },
  {
   "date": "2026-10-27",
   "dictations": 21,
   "words": 3552,
   "audioSeconds": 1586,
   "costUsd": 0.0457,
   "transcribeMs": 5187,
   "cleanupMs": 1134
  },
  {
   "date": "2026-10-28",
   "dictations": 12,
   "words": 3791,
   "audioSeconds": 1879,
   "costUsd": 0.0509,
   "transcribeMs": 10422,
   "cleanupMs": 1717
  },
  {
   "date": "2026-10-29",
   "dictations": 10,
   "words": 3471,
   "audioSeconds": 1796,
   "costUsd": 0.0457,
   "transcribeMs": 11541,
   "cleanupMs": 1697
  },
  {
   "date": "2026-10-30",
   "dictations": 13,
   "words": 4608,
   "audioSeconds": 2423,
   "costUsd": 0.0611,
   "transcribeMs": 9160,
   "cleanupMs": 1646
  },
  {
   "date": "2026-10-31",
   "dictations": 11,
   "words": 3058,
   "audioSeconds": 1605,
   "costUsd": 0.0408,
   "transcribeMs": 7275,
   "cleanupMs": 1388
  },
  {
   "date": "2026-11-01",
   "dictations": 8,
   "words": 2623,
   "audioSeconds": 1371,
   "costUsd": 0.0347,
   "transcribeMs": 6298,
   "cleanupMs": 1676
  },
  {
   "date": "2026-11-02",
   "dictations": 34,
   "words": 9244,
   "audioSeconds": 4860,
   "costUsd": 0.1252,
   "transcribeMs": 5621,
   "cleanupMs": 1631
  },
  {
   "date": "2026-11-03",
   "dictations": 24,
   "words": 9685,
   "audioSeconds": 4996,
   "costUsd": 0.1282,
   "transcribeMs": 11444,
   "cleanupMs": 1821
  },
  {
   "date": "2026-11-04",
   "dictations": 13,
   "words": 3752,
   "audioSeconds": 1976,
   "costUsd": 0.051,
   "transcribeMs": 7317,
   "cleanupMs": 1536
  },
  {
   "date": "2026-11-05",
   "dictations": 15,
   "words": 4750,
   "audioSeconds": 2394,
   "costUsd": 0.063,
   "transcribeMs": 9783,
   "cleanupMs": 1687
  },
  {
   "date": "2026-11-06",
   "dictations": 36,
   "words": 5847,
   "audioSeconds": 2997,
   "costUsd": 0.0796,
   "transcribeMs": 3784,
   "cleanupMs": 1325
  },
  {
   "date": "2026-11-07",
   "dictations": 5,
   "words": 737,
   "audioSeconds": 399,
   "costUsd": 0.0103,
   "transcribeMs": 4509,
   "cleanupMs": 1047
  },
  {
   "date": "2026-11-08",
   "dictations": 40,
   "words": 5768,
   "audioSeconds": 2972,
   "costUsd": 0.079,
   "transcribeMs": 4515,
   "cleanupMs": 2329
  },
  {
   "date": "2026-11-09",
   "dictations": 20,
   "words": 5045,
   "audioSeconds": 2595,
   "costUsd": 0.0677,
   "transcribeMs": 7519,
   "cleanupMs": 3450
  },
  {
   "date": "2026-11-10",
   "dictations": 61,
   "words": 11033,
   "audioSeconds": 5003,
   "costUsd": 0.1433,
   "transcribeMs": 4869,
   "cleanupMs": 1216
  },
  {
   "date": "2026-11-11",
   "dictations": 46,
   "words": 8358,
   "audioSeconds": 4034,
   "costUsd": 0.1113,
   "transcribeMs": 4905,
   "cleanupMs": 1208
  },
  {
   "date": "2026-11-12",
   "dictations": 93,
   "words": 14975,
   "audioSeconds": 7076,
   "costUsd": 0.1991,
   "transcribeMs": 4440,
   "cleanupMs": 1207
  },
  {
   "date": "2026-11-13",
   "dictations": 52,
   "words": 11303,
   "audioSeconds": 5245,
   "costUsd": 0.1468,
   "transcribeMs": 6575,
   "cleanupMs": 1414
  },
  {
   "date": "2026-11-14",
   "dictations": 35,
   "words": 13155,
   "audioSeconds": 6310,
   "costUsd": 0.1714,
   "transcribeMs": 7781,
   "cleanupMs": 1802
  },
  {
   "date": "2026-11-15",
   "dictations": 49,
   "words": 16765,
   "audioSeconds": 7877,
   "costUsd": 0.2185,
   "transcribeMs": 8570,
   "cleanupMs": 1801
  },
  {
   "date": "2026-11-16",
   "dictations": 87,
   "words": 14850,
   "audioSeconds": 7571,
   "costUsd": 0.2045,
   "transcribeMs": 4814,
   "cleanupMs": 1256
  },
  {
   "date": "2026-11-17",
   "dictations": 70,
   "words": 11333,
   "audioSeconds": 5200,
   "costUsd": 0.1478,
   "transcribeMs": 4730,
   "cleanupMs": 1168
  },
  {
   "date": "2026-11-18",
   "dictations": 77,
   "words": 10118,
   "audioSeconds": 5174,
   "costUsd": 0.1426,
   "transcribeMs": 4191,
   "cleanupMs": 1680
  },
  {
   "date": "2026-11-19",
   "dictations": 64,
   "words": 8831,
   "audioSeconds": 3785,
   "costUsd": 0.1131,
   "transcribeMs": 3310,
   "cleanupMs": 1113
  },
  {
   "date": "2026-11-20",
   "dictations": 48,
   "words": 6695,
   "audioSeconds": 3144,
   "costUsd": 0.0896,
   "transcribeMs": 3337,
   "cleanupMs": 1130
  },
  {
   "date": "2026-11-21",
   "dictations": 4,
   "words": 784,
   "audioSeconds": 419,
   "costUsd": 0.0107,
   "transcribeMs": 3570,
   "cleanupMs": 1123
  },
  {
   "date": "2026-11-22",
   "dictations": 9,
   "words": 1559,
   "audioSeconds": 744,
   "costUsd": 0.0208,
   "transcribeMs": 3017,
   "cleanupMs": 1134
  },
  {
   "date": "2026-11-23",
   "dictations": 48,
   "words": 4792,
   "audioSeconds": 2237,
   "costUsd": 0.0642,
   "transcribeMs": 3092,
   "cleanupMs": 1071
  },
  {
   "date": "2026-11-24",
   "dictations": 80,
   "words": 6890,
   "audioSeconds": 3560,
   "costUsd": 0.0983,
   "transcribeMs": 2776,
   "cleanupMs": 939
  },
  {
   "date": "2026-11-25",
   "dictations": 43,
   "words": 5427,
   "audioSeconds": 2637,
   "costUsd": 0.0735,
   "transcribeMs": 3143,
   "cleanupMs": 1013
  },
  {
   "date": "2026-11-26",
   "dictations": 20,
   "words": 3451,
   "audioSeconds": 1683,
   "costUsd": 0.0462,
   "transcribeMs": 3493,
   "cleanupMs": 1148
  },
  {
   "date": "2026-11-27",
   "dictations": 34,
   "words": 5452,
   "audioSeconds": 2545,
   "costUsd": 0.0716,
   "transcribeMs": 4120,
   "cleanupMs": 1201
  },
  {
   "date": "2026-11-28",
   "dictations": 44,
   "words": 6226,
   "audioSeconds": 2849,
   "costUsd": 0.0817,
   "transcribeMs": 3847,
   "cleanupMs": 1120
  },
  {
   "date": "2026-11-29",
   "dictations": 44,
   "words": 4690,
   "audioSeconds": 2317,
   "costUsd": 0.0639,
   "transcribeMs": 3399,
   "cleanupMs": 998
  },
  {
   "date": "2026-11-30",
   "dictations": 62,
   "words": 7759,
   "audioSeconds": 3688,
   "costUsd": 0.1046,
   "transcribeMs": 2828,
   "cleanupMs": 1142
  },
  {
   "date": "2026-12-01",
   "dictations": 74,
   "words": 9878,
   "audioSeconds": 4508,
   "costUsd": 0.1321,
   "transcribeMs": 3413,
   "cleanupMs": 1159
  },
  {
   "date": "2026-12-02",
   "dictations": 59,
   "words": 6440,
   "audioSeconds": 3070,
   "costUsd": 0.0847,
   "transcribeMs": 2740,
   "cleanupMs": 966
  },
  {
   "date": "2026-12-03",
   "dictations": 14,
   "words": 891,
   "audioSeconds": 416,
   "costUsd": 0.0117,
   "transcribeMs": 2509,
   "cleanupMs": 852
  },
  {
   "date": "2026-12-04",
   "dictations": 1,
   "words": 878,
   "audioSeconds": 369,
   "costUsd": 0.011,
   "transcribeMs": 9637,
   "cleanupMs": 3565
  }
 ]
};
