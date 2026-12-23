using System;
using BagaBoo.Core;
using BagaBoo.Core.Rules;
using Godot;
using Newtonsoft.Json.Linq;

namespace BagaBoo.Game
{
    /// <summary>Red Light, Green Light: lalka, światła hali i bieg według RedLight.</summary>
    public sealed partial class RedLightLevel : ModeLevel
    {
        RedLight round; Doll doll; float yaw = Mathf.Pi; Color light = Amber, fog; float density;
        protected override (string, string[]) Intro => ("Red Light, Green Light", new[] { "Run to the finish line at the end of the hall. The doll watches you.", "GREEN: run! RED: freeze at once. After a short moment, any movement sends you back to the start.", "First to cross the line wins 200 Bagabucks (with 2+ players).", "Playing alone? It is a time trial: beat the par time for a reward. Your best run shows as a ghost." });

        protected override void Build()
        {
            round = new RedLight(this, On) { Move = MoveTo }; doll = Doll.Create("mannequin", Root.Mats, this); doll.Size = 3.4f; doll.Tint(new Color(1, .93f, .86f)); StartGhost(); var f = View.Layout.FogColor; fog = f == null ? Colors.Black : new Color((float)f[0], (float)f[1], (float)f[2]); density = View.FogDensity;
        }
        void On(RedLight.Event e, int n)
        {
            switch (e)
            {
                case RedLight.Event.Countdown: Me.Motor.FaceWorldYaw(0); GhostReset(); Root.Toast("Get ready!"); break;
                case RedLight.Event.Second: Audio.Play("beep", Me.HeadAt, .8f); break;
                case RedLight.Event.Go: Audio.Play("go", Me.HeadAt); Root.Toast("GO! Run on green, freeze on red!"); break;
                case RedLight.Event.Red: Audio.Play("alarm", Me.HeadAt); Haptic(.5, 150); break;
                case RedLight.Event.Green: Audio.Play("go", Me.HeadAt, .7f); break;
                case RedLight.Event.Caught: Me.Motor.FaceWorldYaw(0); Root.Toast("You moved! Back to the start."); Audio.Play("alarm", Me.HeadAt, 1, .6f); Haptic(.8, 250); break;
                case RedLight.Event.Finished: Root.Toast("Finished! " + round.MyTime.ToString("0.0") + " s"); Audio.Play("win", Me.HeadAt); break;
                case RedLight.Event.Over: Results(); break;
                case RedLight.Event.Cleared: GhostReset(); break;
            }
        }
        void Results()
        {
            var (kind, place, time) = round.Outcome;
            if (kind == "won") Root.Toast("You won!"); else if (kind == "place") Root.Toast("You finished #" + place); else if (kind == "dnf") Root.Toast("You did not make it");
            else if (kind == "timeout") Root.Toast("Time ran out. Try again!"); else { GhostFinish(Root.RecordTime("redlight", time), time); Root.Toast(kind == "par" ? $"Under par ({RedLight.Par} s)! {time:0.0} s" : $"Finished in {time:0.0} s. Par is {RedLight.Par} s"); }
            int pay = RaceLogic.Reward(kind); if (pay > 0) Root.Pay("redlight", pay, pay, kind == "won" ? "won Red Light" : "beat the par time"); Root.Persist();
        }
        protected override void Tick(float dt)
        {
            round.Speed = Me.Motor.Velocity.HorizontalLength; round.Update(dt, Me.Motor.Position); Me.Frozen = round.Frozen; bool play = round.Phase == "play", red = play && round.Red; GhostStep(dt, play && !round.Done && round.Alone);
            yaw = Mathf.LerpAngle(yaw, red ? 0 : Mathf.Pi, Mathf.Min(1, dt * (red ? 14 : 5))); doll.Eyes(red); doll.Look = red ? Mathf.Sin((float)round.Clock * 2.2f) * 22 : 0; doll.Move(new Vector3(0, .5f, (float)RedLight.DollZ), new Vector3(Mathf.Sin(yaw), 0, Mathf.Cos(yaw)), dt);
            light = light.Lerp(!play ? Amber : red ? Red : Green, Mathf.Min(1, dt * 10)); var c = light; c.A = 1; for (int i = 0; i < 4; i++) View.Tint(100 + i, c); View.SetFog(fog.Lerp(light, .16f), density + .004f); Me.SetAmbient(Colors.White.Lerp(light, .35f));
            var (text, col) = round.Watching ? ("Watch this run. You join the next one.", Amber) : round.Phase == "wait" ? ("Starts soon", Amber) : round.Phase == "countdown" ? ("Get ready " + Math.Ceiling(round.T), Amber) : round.Phase == "results" ? (round.Place > 0 ? "Finished #" + round.Place : "Round over", Green) : round.Done ? ("Finished" + (round.Place > 0 ? " #" + round.Place : ""), Green) : round.Held > 0 ? ("BACK TO START", Red) : red ? ("FREEZE!", Red) : ("RUN!", Green);
            Hud.Show(play || round.Done ? Precise(round.MyTime) : GameRoot.Clock(Math.Max(0, round.T)), text, col, (Solo ? "Time trial, par " + RedLight.Par + " s" : "Racers: " + Here.Count) + "   Sent back: " + round.Caught);
        }
        static string Precise(double t) => $"{(int)t / 60}:{(int)t % 60:00}.{(int)(t * 10) % 10}";
        public override void Receive(JObject data, int from) => round.Receive(data, from);
    }
}
