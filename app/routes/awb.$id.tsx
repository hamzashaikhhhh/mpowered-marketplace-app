import type { LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";
import { supabase } from "../supabase.server";

export const loader = async ({ params }: LoaderFunctionArgs) => {
  const { id } = params;
  
  const { data: shipment } = await supabase
    .from("shipments")
    .select("*")
    .eq("id", id)
    .single();

  if (!shipment) {
    throw new Response("Shipment Not Found", { status: 404 });
  }

  return { shipment };
};

export default function PrintAWB() {
  const { shipment } = useLoaderData<typeof loader>();

  // If the API failed with dummy keys, show a placeholder so the barcode renders
  const displayTracking = shipment.tracking_number === "PENDING" ? "LEO123456789" : shipment.tracking_number;
  const barcodeUrl = `https://barcode.tec-it.com/barcode.ashx?data=${displayTracking}&code=Code128&translate-esc=on`;
  
  const courierLogo = "https://upload.wikimedia.org/wikipedia/en/thumb/5/52/Leopards_Courier_logo.png/320px-Leopards_Courier_logo.png";

  // Dynamic Service Type Logic
  let serviceType = "ECONOMY";
  const courierStr = (shipment.assigned_courier || "").toUpperCase();
  if (courierStr.includes("OVERLAND")) serviceType = "OVERLAND";
  else if (courierStr.includes("OVERNIGHT")) serviceType = "OVERNIGHT";

  return (
    <div className="awb-print-container">
      <style>{`
        @media print {
          @page { size: A4; margin: 0.4in; }
          body { 
            margin: 0; 
            padding: 0; 
            background-color: white; 
            -webkit-print-color-adjust: exact; 
          }
          .awb-print-container { 
            page-break-after: avoid;
            page-break-inside: avoid;
            margin: 0 auto;
          }
        }
        
        body { 
          background-color: #525659; 
          display: flex; 
          justify-content: center; 
          padding-top: 20px; 
          margin: 0; 
        }
        
        .awb-print-container {
          width: 7.2in;
          height: 3.4in; /* Exact height to fit 3 labels on an A4 sheet */
          background-color: white;
          border: 2px solid black;
          box-sizing: border-box;
          font-family: Arial, sans-serif;
          color: black;
          overflow: hidden;
          position: relative;
        }

        .flex { display: flex; }
        .w-label { width: 75px; display: inline-block; }
        .text-xs { font-size: 10px; line-height: 1.5; }
        .text-sm { font-size: 12px; }
        .text-md { font-size: 16px; }
        .font-bold { font-weight: bold; }
        .border-bottom { border-bottom: 2px solid black; }
        .border-right { border-right: 2px solid black; }
      `}</style>

      {/* Header: Logo, Service Type, Barcode */}
      <div className="flex border-bottom" style={{ justifyContent: "space-between", alignItems: "center", padding: "8px 12px" }}>
         <div style={{ width: "25%" }}>
           <img src={courierLogo} alt="Logo" style={{ width: "130px", objectFit: "contain" }} />
         </div>
         <div style={{ width: "35%", textAlign: "center", lineHeight: "1.2" }}>
           <div className="font-bold" style={{ fontSize: "22px", letterSpacing: "1px" }}>{serviceType}</div>
           <div className="font-bold text-sm">COD PARCEL</div>
         </div>
         <div style={{ width: "40%", textAlign: "right" }}>
           <img src={barcodeUrl} alt="Barcode" style={{ width: "100%", height: "45px", objectFit: "fill" }} />
           <div className="font-bold" style={{ fontSize: "11px", letterSpacing: "2px", marginTop: "4px", textAlign: "center" }}>
             {displayTracking}
           </div>
         </div>
      </div>

      {/* Main Details Section */}
      <div className="flex border-bottom" style={{ height: "115px" }}>
         
         {/* Left Col: Finances & Routing */}
         <div className="border-right" style={{ width: "38%", padding: "8px 12px" }}>
            <div className="flex font-bold" style={{ justifyContent: "space-between", marginBottom: "8px" }}>
               <span className="text-sm">COD AMOUNT:</span>
               <span className="text-md">PKR 0.00</span>
            </div>
            <div className="text-xs flex"><span className="font-bold w-label">Order ID:</span><span>{shipment.order_number}</span></div>
            <div className="text-xs flex"><span className="font-bold w-label">Weight:</span><span>{shipment.weight_kg} KG</span></div>
            <div className="text-xs flex"><span className="font-bold w-label">Pieces:</span><span>1 PCS</span></div>
            <div className="text-xs flex"><span className="font-bold w-label">Origin:</span><span>HYDERABAD</span></div>
         </div>

         {/* Right Col: Customer Details */}
         <div style={{ width: "62%", padding: "8px 12px" }}>
            <div className="text-xs flex"><span className="font-bold w-label">Consignee:</span><span className="font-bold text-sm">{shipment.customer_name}</span></div>
            <div className="text-xs flex"><span className="font-bold w-label">Contact:</span><span>{shipment.customer_phone}</span></div>
            <div className="text-xs flex"><span className="font-bold w-label">Destination:</span><span className="font-bold text-md">CITY</span></div>
            <div className="text-xs flex" style={{ marginTop: "6px" }}>
              <span className="font-bold w-label">Address:</span>
              <span style={{ flex: 1 }}>[Pending DB Sync]</span>
            </div>
         </div>
      </div>

      {/* Shipper & Return Info */}
      <div className="flex text-xs border-bottom">
         <div className="border-right" style={{ width: "50%", padding: "6px 12px" }}>
           <span className="font-bold">Shipper:</span> Store Name (0000000000)
         </div>
         <div style={{ width: "50%", padding: "6px 12px" }}>
           <span className="font-bold">Return Addr:</span> Store Return Address Here
         </div>
      </div>

      {/* Instructions & Footer */}
      <div style={{ padding: "6px 12px", backgroundColor: "#fdfdfd" }}>
         <div className="text-xs">
           <span className="font-bold">Special Instruction:</span> Please ensure exact change. Do not open parcel before payment is received.
         </div>
         <div className="flex font-bold" style={{ justifyContent: "space-between", marginTop: "10px", fontSize: "10px" }}>
            <div>www.leopardscourier.com</div>
            <div>WhatsApp: 0345 536 7273</div>
            <div>UAN: 111 300 786</div>
         </div>
      </div>
      
      <script dangerouslySetInnerHTML={{ __html: 'window.onload = function() { window.print(); }' }} />
    </div>
  );
}