/**
 * A lamp behind the letters. Every pixel looks towards the lamp and adds up how
 * much of the way leads through open letterforms, so the beams have the shape of
 * the font. They get softer with distance and split a little into warm and cool.
 */
const cover = `#version 300 es
in vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`
const noise = `
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float value(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}`
const beams = `#version 300 es
precision highp float;
uniform sampler2D ink;uniform vec2 res,size,lamp;uniform float time,reach;
out vec4 o;${noise}
float open(vec2 p,float lod){vec2 u=p/size;
if(u.x<0.||u.x>1.||u.y<0.||u.y>1.)return 0.;return textureLod(ink,u,lod).r;}
void main(){
vec2 p=vec2(gl_FragCoord.x,res.y-gl_FragCoord.y)/res*size,to=lamp-p;
float D=length(to);vec2 d=to/D;
float far=min(D,reach),j=hash(gl_FragCoord.xy+floor(time*24.)*7.13),all=0.;
vec3 sum=vec3(0.);
const int N=72;
for(int i=0;i<N;i++){
float s=(float(i)+j)/float(N),k=s*s,w=s*exp(-3.1*k);
float t=far*k,lod=.4+4.6*sqrt(k);
vec2 q=p+d*t;
sum+=w*vec3(open(q+d*t*.085,lod),open(q,lod),open(q-d*t*.075,lod));
all+=w;}
sum/=all;
float angle=atan(d.x,d.y);
float haze=value(vec2(angle*9.+time*.05,D*.0016-time*.07))*.6+value(vec2(angle*31.-time*.08,D*.004-time*.12))*.4;
float fall=1./(1.+pow(D/max(size.x*.62,size.y*.52),2.6));
o=vec4(sqrt(clamp(sum*mix(.55,1.35,haze)*fall*1.7,0.,1.)),1.);}`
const finish = `#version 300 es
precision highp float;
uniform sampler2D rays;uniform vec2 res,size;uniform vec3 paper,glow;uniform float power,light,fade,time,up;
out vec4 o;${noise}
void main(){
vec2 u=gl_FragCoord.xy/res,p=vec2(u.x,1.-u.y)*size;
vec3 l=texture(rays,u).rgb;l*=l;
l=max(vec3(0.),mix(vec3(dot(l,vec3(.3,.5,.2))),l,1.35));
// A fine screen, like the mesh on a light table.
vec2 g=abs(fract(p/4.)-.5);
float mesh=smoothstep(.22,.5,max(g.x,g.y));
l*=1.-.34*mesh;
float v=up>.5?p.y/size.y:1.-p.y/size.y;
l*=smoothstep(0.,fade,v)*power;
vec3 c=light>.5?paper-l*(paper-glow):paper+l*(glow-paper);
c+=(hash(gl_FragCoord.xy+fract(time)*91.)-.5)*(1.6+7.*l.g)/255.;
o=vec4(c,1.);}`

type Program = { id: WebGLProgram; at: (name: string) => WebGLUniformLocation | null }
export class Light {
  private gl: WebGL2RenderingContext | null
  private first!: Program
  private last!: Program
  private inkMap!: WebGLTexture
  private rays!: WebGLTexture
  private target!: WebGLFramebuffer
  private plate = document.createElement('canvas')
  private pen = this.plate.getContext('2d', { willReadFrequently: false })!
  private w = 0
  private h = 0
  private rw = 0
  private rh = 0
  private lamp = [0, 0]
  /** Share of the height over which the light runs out at the bottom. */
  fade = 0.42
  power = 1
  /** How bright this lamp gets at most. */
  strength = 1
  reach = 1500
  paper = [13, 13, 12]
  glow = [255, 250, 240]
  bright = false
  /** The lamp stands below and shines upwards. */
  up = false
  constructor(private canvas: HTMLCanvasElement) {
    // Transparent until the first frame, so an undrawn canvas shows the paper behind it.
    this.gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      powerPreference: 'high-performance',
    })
    const gl = this.gl
    if (!gl) return
    canvas.addEventListener('webglcontextlost', () => (this.gl = null))
    this.first = this.make(beams)
    this.last = this.make(finish)
    const corners = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, corners)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    this.inkMap = this.texture(gl.LINEAR_MIPMAP_LINEAR)
    this.rays = this.texture(gl.LINEAR)
    this.target = gl.createFramebuffer()!
  }
  get works() {
    return Boolean(this.gl)
  }
  private make(source: string): Program {
    const gl = this.gl!,
      id = gl.createProgram()!
    for (const [type, code] of [
      [gl.VERTEX_SHADER, cover],
      [gl.FRAGMENT_SHADER, source],
    ] as const) {
      const s = gl.createShader(type)!
      gl.shaderSource(s, code)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s) ?? 'Shader')
      gl.attachShader(id, s)
    }
    gl.bindAttribLocation(id, 0, 'a')
    gl.linkProgram(id)
    const kept = new Map<string, WebGLUniformLocation | null>()
    return {
      id,
      at: (name) => {
        if (!kept.has(name)) kept.set(name, gl.getUniformLocation(id, name))
        return kept.get(name)!
      },
    }
  }
  private texture(min: number) {
    const gl = this.gl!,
      t = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    return t
  }
  size(w: number, h: number) {
    const gl = this.gl
    if (!gl || (w === this.w && h === this.h) || !w || !h) return
    this.w = w
    this.h = h
    const ratio = Math.min(devicePixelRatio || 1, 2)
    this.canvas.width = Math.round(w * ratio)
    this.canvas.height = Math.round(h * ratio)
    const k = Math.min(1, 1200 / w)
    this.plate.width = Math.round(w * k)
    this.plate.height = Math.round(h * k)
    const r = Math.min(0.6, 640 / w)
    this.rw = Math.round(w * r)
    this.rh = Math.round(h * r)
    gl.bindTexture(gl.TEXTURE_2D, this.rays)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, this.rw, this.rh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.rays, 0)
  }
  /** Cut the letters out of the plate in front of the lamp. */
  cut(outline: string, x = 0, y = 0) {
    const gl = this.gl
    if (!gl || !this.w) return
    const { pen, plate } = this,
      k = plate.width / this.w
    pen.setTransform(1, 0, 0, 1, 0, 0)
    pen.fillStyle = '#000'
    pen.fillRect(0, 0, plate.width, plate.height)
    pen.setTransform(k, 0, 0, k, x * k, y * k)
    pen.fillStyle = '#fff'
    pen.fill(new Path2D(outline))
    gl.bindTexture(gl.TEXTURE_2D, this.inkMap)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, plate)
    gl.generateMipmap(gl.TEXTURE_2D)
  }
  aim(x: number, y: number) {
    this.lamp = [x, y]
  }
  draw(time: number) {
    const gl = this.gl
    if (!gl || !this.w) return
    const { first, last } = this
    gl.activeTexture(gl.TEXTURE0)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target)
    gl.viewport(0, 0, this.rw, this.rh)
    gl.useProgram(first.id)
    gl.bindTexture(gl.TEXTURE_2D, this.inkMap)
    gl.uniform1i(first.at('ink'), 0)
    gl.uniform2f(first.at('res'), this.rw, this.rh)
    gl.uniform2f(first.at('size'), this.w, this.h)
    gl.uniform2f(first.at('lamp'), this.lamp[0], this.lamp[1])
    gl.uniform1f(first.at('time'), time)
    gl.uniform1f(first.at('reach'), this.reach)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, this.canvas.width, this.canvas.height)
    gl.useProgram(last.id)
    gl.bindTexture(gl.TEXTURE_2D, this.rays)
    gl.uniform1i(last.at('rays'), 0)
    gl.uniform2f(last.at('res'), this.canvas.width, this.canvas.height)
    gl.uniform2f(last.at('size'), this.w, this.h)
    gl.uniform3f(last.at('paper'), this.paper[0] / 255, this.paper[1] / 255, this.paper[2] / 255)
    gl.uniform3f(last.at('glow'), this.glow[0] / 255, this.glow[1] / 255, this.glow[2] / 255)
    gl.uniform1f(last.at('power'), this.power * this.strength)
    gl.uniform1f(last.at('light'), this.bright ? 1 : 0)
    gl.uniform1f(last.at('up'), this.up ? 1 : 0)
    gl.uniform1f(last.at('fade'), this.fade)
    gl.uniform1f(last.at('time'), time % 97)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
}
