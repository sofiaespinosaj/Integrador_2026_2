-- redis-script.lua
-- HU08: Lock optimista First-Come, First-Served para aceptación de servicios
-- KEYS[1] = service:{servicioId}:winner
-- ARGV[1] = conductorId
-- Retorna: 1 si el conductor ganó la carrera, 0 si otro conductor ya ganó antes

if redis.call('SETNX', KEYS[1], ARGV[1]) == 1 then
  redis.call('EXPIRE', KEYS[1], 120)
  return 1
else
  return 0
end
