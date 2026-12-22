import { deflateSync, gzipSync } from 'node:zlib';

export function captureFile(name: string, gzip = false, courseId: number | null = 10606) {
  const bytes = Buffer.alloc(127);
  for (const [offset, value] of [
    [0, 4],
    [4, 1],
    [12, 1],
    [16, 12],
    [20, 31],
    [28, 2],
    [32, 16],
    [72, 0],
    [107, 1],
    [119, 0],
    [123, 200001]
  ] as const)
    bytes.writeInt32LE(value, offset);
  for (const [offset, value] of [
    [8, 20],
    [52, 1],
    [56, 14],
    [76, 118.42],
    [84, 0.12],
    [90, 1780],
    [113, 0.5]
  ] as const)
    bytes.writeFloatLE(value, offset);
  for (const [offset, value] of [
    [44, 5000],
    [46, 1400],
    [48, 1000],
    [60, 5000],
    [62, 1600],
    [64, 900],
    [111, 14]
  ] as const)
    bytes.writeUInt16LE(value, offset);
  bytes[94] = 2;
  bytes[117] = 3;
  bytes[118] = 2;
  const json = Buffer.from(
    JSON.stringify({
      race_horse_data_array: [
        { card_id: 100101, chara_name: 'Uploaded Special Week', speed: 1200, skill_array: [200001] }
      ],
      race_scenario: deflateSync(bytes).toString('base64'),
      race_course_set: { id: courseId, lane_distance_max: 16.875 }
    })
  );

  return {
    name,
    mimeType: gzip ? 'application/gzip' : 'application/json',
    buffer: gzip ? gzipSync(json) : json
  };
}
