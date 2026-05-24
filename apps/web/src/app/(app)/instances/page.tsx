"use client";

import { useEffect, useState } from "react";
import { evolution } from "@/lib/evolution-sdk";
import { createClient } from "@/utils/supabase/client";
import { Button } from "@/components/ui/Button";
import { Loader2, Smartphone, CheckCircle, Plus, RefreshCw } from "lucide-react";
import Image from "next/image";

export default function InstancesPage() {
  const [instance, setInstance] = useState<{ id: string; instance_name: string; status: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [qrCode, setQrCode] = useState<string | null>(null);
  const supabase = createClient();

  useEffect(() => {
    fetchInstance();
  }, []);

  const fetchInstance = async () => {
    setLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const { data } = await supabase
      .from("whatsapp_instances")
      .select("*")
      .eq("user_id", user.id)
      .single();

    if (data) {
      setInstance(data);
      checkConnectionState(data.instance_name);
    }
    setLoading(false);
  };

  const checkConnectionState = async (instanceName: string) => {
    try {
      const state = await evolution.instances.state(instanceName);
      // Example state: { instance: { state: "open" } }
      const status = state?.instance?.state || state?.state || "disconnected";
      
      if (status === "open") {
        setInstance(prev => prev ? { ...prev, status: "connected" } : null);
        setQrCode(null);
      } else if (status === "connecting") {
        setInstance(prev => prev ? { ...prev, status: "connecting" } : null);
      } else {
        // If not connected, fetch the QR code to connect
        const connectRes = await evolution.instances.connect(instanceName);
        if (connectRes?.base64) {
          setQrCode(connectRes.base64);
        }
      }
    } catch (err) {
      console.error("Failed to check state:", err);
    }
  };

  const createInstance = async () => {
    setCreating(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const instanceName = `user_${user.id.replace(/-/g, "").substring(0, 10)}`;

      // 1. Tell Evolution API to create the instance
      let res: any = null;
      try {
        res = await evolution.instances.create({
          instanceName,
          qrcode: true,
          integration: "WHATSAPP-BAILEYS"
        });
      } catch (err: any) {
        if (err.status === 403) {
          console.log("Instance already exists, proceeding to connect");
        } else {
          throw err;
        }
      }

      // 2. Save it to our database
      const { data, error } = await supabase
        .from("whatsapp_instances")
        .upsert({
          user_id: user.id,
          instance_name: instanceName,
          status: "disconnected"
        }, { onConflict: "instance_name" })
        .select()
        .single();

      if (error) throw error;
      
      setInstance(data);

      if (res?.base64 || res?.qrcode?.base64) {
        setQrCode(res.base64 || res.qrcode.base64);
      } else {
        // Fallback to calling connect explicitly
        checkConnectionState(instanceName);
      }
    } catch (err) {
      console.error("Failed to create instance:", err);
      alert("Failed to create WhatsApp connection.");
    } finally {
      setCreating(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center h-full">
        <Loader2 className="animate-spin text-primary h-8 w-8" />
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto py-10 px-6">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900">WhatsApp Connection</h1>
        <p className="text-gray-500 mt-2">Connect your personal phone number to start messaging.</p>
      </div>

      {!instance ? (
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-10 text-center flex flex-col items-center">
          <div className="bg-primary/10 p-4 rounded-full mb-6">
            <Smartphone className="h-10 w-10 text-primary" />
          </div>
          <h2 className="text-xl font-semibold mb-2">No WhatsApp Connection</h2>
          <p className="text-gray-500 max-w-md mb-8">
            You don't have a connected WhatsApp number yet. Create a new instance to generate a QR code and link your phone.
          </p>
          <Button onClick={createInstance} disabled={creating} className="flex items-center gap-2">
            {creating ? <Loader2 className="animate-spin h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {creating ? "Creating..." : "Create Instance"}
          </Button>
        </div>
      ) : (
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-8">
          <div className="flex items-center justify-between mb-8 pb-6 border-b border-gray-100">
            <div>
              <h2 className="text-xl font-semibold">Your Instance</h2>
              <p className="text-sm font-mono text-gray-500 mt-1">{instance.instance_name}</p>
            </div>
            <div>
              {instance.status === "connected" ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-green-50 text-green-700 text-sm font-medium border border-green-200">
                  <span className="h-2 w-2 rounded-full bg-green-500"></span>
                  Connected
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-yellow-50 text-yellow-700 text-sm font-medium border border-yellow-200">
                  <span className="h-2 w-2 rounded-full bg-yellow-500 animate-pulse"></span>
                  Waiting for QR Code
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col items-center py-6">
            {instance.status === "connected" ? (
              <div className="text-center space-y-4">
                <CheckCircle className="h-16 w-16 text-green-500 mx-auto" />
                <h3 className="text-2xl font-medium text-gray-900">Phone Linked!</h3>
                <p className="text-gray-500">Your WhatsApp is connected and ready to send messages.</p>
              </div>
            ) : qrCode ? (
              <div className="text-center space-y-6">
                <div className="bg-gray-50 p-6 rounded-2xl inline-block border border-gray-100">
                  <img src={qrCode} alt="WhatsApp QR Code" className="h-64 w-64 object-contain mix-blend-multiply" />
                </div>
                <div className="max-w-sm mx-auto">
                  <h3 className="text-lg font-medium text-gray-900 mb-2">Scan with WhatsApp</h3>
                  <ol className="text-sm text-gray-500 space-y-2 text-left list-decimal list-inside">
                    <li>Open WhatsApp on your phone</li>
                    <li>Tap <strong>Menu</strong> or <strong>Settings</strong></li>
                    <li>Select <strong>Linked Devices</strong></li>
                    <li>Tap <strong>Link a Device</strong> and scan this code</li>
                  </ol>
                </div>
                <Button variant="outline" onClick={() => checkConnectionState(instance.instance_name)} className="mt-4">
                  <RefreshCw className="h-4 w-4 mr-2" />
                  Refresh Status
                </Button>
              </div>
            ) : (
              <div className="flex flex-col items-center text-gray-400 py-10">
                <Loader2 className="animate-spin h-8 w-8 mb-4" />
                <p>Generating QR Code...</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
