(module
  (func $convert (export "fahrenheit") (param $c i32) (result i32)
    local.get $c
    i32.const 9
    i32.mul
    i32.const 5
    i32.div_s
    i32.const 32
    i32.add)
  (func (export "distance") (param $a i32) (param $b i32) (result i32)
    local.get $b
    call $convert
    local.get $a
    call $convert
    i32.sub))
